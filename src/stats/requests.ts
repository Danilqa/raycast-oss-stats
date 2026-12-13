import type { GitHubRepo } from "../projects/types";

const TIMEOUT_MS = 8_000;
const RATE_LIMIT_FALLBACK_MS = 60 * 60 * 1000;

type Host = "npm" | "GitHub" | "ungh.cc";

export class NotFoundError extends Error {
  name = "NotFoundError";
}

export class RateLimitedError extends Error {
  name = "RateLimitedError";
  /** Epoch ms after which the host may be asked again. */
  readonly retryAt: number;

  constructor(message: string, retryAt: number) {
    super(message);
    this.retryAt = retryAt;
  }
}

export class RequestError extends Error {
  name = "RequestError";
}

export async function fetchDownloads(pkg: string, start: string, end: string, signal?: AbortSignal): Promise<number> {
  const response = await get(`https://api.npmjs.org/downloads/point/${start}:${end}/${pkg}`, "npm", signal);
  ensureOk(response, "npm", `No npm package named "${pkg}"`);
  const body = await readJson(response, "npm", signal);
  if (!isRecord(body) || typeof body.downloads !== "number") {
    throw unreadable("npm");
  }
  // npm silently shortens ranges longer than 18 months; a moved start would undercount.
  if (body.start !== start) {
    throw new RequestError(`npm returned downloads from ${String(body.start)} instead of ${start}`);
  }
  return body.downloads;
}

export async function fetchLatestManifest(
  pkg: string,
  signal?: AbortSignal,
): Promise<{ name: string; repository?: unknown }> {
  const response = await get(`https://registry.npmjs.org/${pkg}/latest`, "npm", signal);
  ensureOk(response, "npm", `No npm package named "${pkg}"`);
  const body = await readJson(response, "npm", signal);
  if (!isRecord(body) || typeof body.name !== "string") {
    throw unreadable("npm");
  }
  return { name: body.name, repository: body.repository };
}

export async function fetchGitHubRepo(
  repo: GitHubRepo,
  options: { token?: string; etag?: string },
  signal?: AbortSignal,
): Promise<{ modified: true; stars: number; fullName: string; etag?: string } | { modified: false }> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "raycast-oss-stats",
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.etag) {
    headers["If-None-Match"] = options.etag;
  }
  const response = await get(`https://api.github.com/repos/${repo.owner}/${repo.repo}`, "GitHub", signal, headers);
  if (response.status === 304) {
    return { modified: false };
  }
  if (response.status === 429) {
    throw new RateLimitedError(
      "GitHub rate limit reached",
      gitHubRetryAt(response) ?? Date.now() + RATE_LIMIT_FALLBACK_MS,
    );
  }
  if (response.status === 403) {
    const retryAt = gitHubRetryAt(response);
    if (retryAt !== undefined) {
      throw new RateLimitedError("GitHub rate limit reached", retryAt);
    }
    throw new RequestError("GitHub answered 403");
  }
  ensureOk(response, "GitHub", `No GitHub repository ${repo.owner}/${repo.repo}`);
  const body = await readJson(response, "GitHub", signal);
  if (!isRecord(body) || typeof body.stargazers_count !== "number" || typeof body.full_name !== "string") {
    throw unreadable("GitHub");
  }
  return {
    modified: true,
    stars: body.stargazers_count,
    fullName: body.full_name,
    etag: response.headers.get("etag") ?? undefined,
  };
}

export async function fetchUnghStars(repo: GitHubRepo, signal?: AbortSignal): Promise<number> {
  const response = await get(`https://ungh.cc/repos/${repo.owner}/${repo.repo}`, "ungh.cc", signal);
  ensureOk(response, "ungh.cc", `No GitHub repository ${repo.owner}/${repo.repo}`);
  const body = await readJson(response, "ungh.cc", signal);
  if (!isRecord(body) || !isRecord(body.repo) || typeof body.repo.stars !== "number") {
    throw unreadable("ungh.cc");
  }
  return body.repo.stars;
}

export async function fetchRepoPackageJson(
  repo: GitHubRepo,
  signal?: AbortSignal,
): Promise<{ name?: string; private?: boolean } | undefined> {
  const url = `https://raw.githubusercontent.com/${repo.owner}/${repo.repo}/HEAD/package.json`;
  const response = await get(url, "GitHub", signal);
  if (response.status === 404) {
    return undefined;
  }
  ensureOk(response, "GitHub", `No package.json in ${repo.owner}/${repo.repo}`);
  const text = await readText(response, "GitHub", signal);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(body)) {
    return undefined;
  }
  const manifest: { name?: string; private?: boolean } = {};
  if (typeof body.name === "string") {
    manifest.name = body.name;
  }
  if (typeof body.private === "boolean") {
    manifest.private = body.private;
  }
  return manifest;
}

async function get(
  url: string,
  host: Host,
  signal: AbortSignal | undefined,
  headers?: Record<string, string>,
): Promise<Response> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    return await fetch(url, { headers, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  } catch {
    throw noResponse(host, signal);
  }
}

async function readText(response: Response, host: Host, signal: AbortSignal | undefined): Promise<string> {
  try {
    return await response.text();
  } catch {
    throw noResponse(host, signal);
  }
}

async function readJson(response: Response, host: Host, signal: AbortSignal | undefined): Promise<unknown> {
  const text = await readText(response, host, signal);
  try {
    return JSON.parse(text);
  } catch {
    throw unreadable(host);
  }
}

function ensureOk(response: Response, host: Host, notFoundMessage: string): void {
  if (response.status === 404) {
    throw new NotFoundError(notFoundMessage);
  }
  if (response.status === 429) {
    throw new RateLimitedError(
      `${host} rate limit reached`,
      retryAfter(response) ?? Date.now() + RATE_LIMIT_FALLBACK_MS,
    );
  }
  if (!response.ok) {
    throw new RequestError(`${host} answered ${response.status}`);
  }
}

function gitHubRetryAt(response: Response): number | undefined {
  const after = retryAfter(response);
  if (after !== undefined) {
    return after;
  }
  if (response.headers.get("x-ratelimit-remaining") !== "0") {
    return undefined;
  }
  const reset = Number(response.headers.get("x-ratelimit-reset") ?? Number.NaN);
  return Number.isFinite(reset) ? reset * 1000 : Date.now() + RATE_LIMIT_FALLBACK_MS;
}

/** `Retry-After` is either a number of seconds or an HTTP date. */
function retryAfter(response: Response): number | undefined {
  const value = response.headers.get("retry-after");
  if (value === null || value.trim() === "") {
    return undefined;
  }
  const seconds = Number(value);
  if (Number.isFinite(seconds)) {
    return Date.now() + seconds * 1000;
  }
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : date;
}

function noResponse(host: Host, signal: AbortSignal | undefined): unknown {
  // A cancellation by the caller is not a failed request; let it surface as the caller's own abort.
  return signal?.aborted ? signal.reason : new RequestError(`${host} did not respond`);
}

function unreadable(host: Host): RequestError {
  return new RequestError(`${host} sent an unreadable response`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
