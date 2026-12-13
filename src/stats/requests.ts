import type { GitHubRepo } from "../projects/types";
import {
  ensureOk,
  get,
  RATE_LIMIT_FALLBACK_MS,
  RateLimitedError,
  readJson,
  RequestError,
  retryAfter,
  unreadable,
} from "../utils/api";
import { isRecord } from "../utils/json";

interface GitHubRepoOptions {
  token?: string | undefined;
  etag?: string | undefined;
}

interface ModifiedRepo {
  modified: true;
  stars: number;
  fullName: string;
  etag?: string | undefined;
}

interface UnmodifiedRepo {
  modified: false;
}

export async function fetchDownloads(pkg: string, start: string, end: string, signal?: AbortSignal): Promise<number> {
  const response = await get(`https://api.npmjs.org/downloads/point/${start}:${end}/${pkg}`, "npm", signal);
  ensureOk(response, "npm", `No npm package named "${pkg}"`);
  const body = await readJson(response, "npm", signal);
  if (!isRecord(body)) {
    throw unreadable("npm");
  }
  const { downloads, start: returnedStart } = body;
  if (typeof downloads !== "number") {
    throw unreadable("npm");
  }
  // npm silently shortens ranges longer than 18 months; a moved start would undercount.
  if (returnedStart !== start) {
    throw new RequestError(`npm returned downloads from ${String(returnedStart)} instead of ${start}`);
  }
  return downloads;
}

export async function fetchGitHubRepo(
  repo: GitHubRepo,
  options: GitHubRepoOptions,
  signal?: AbortSignal,
): Promise<ModifiedRepo | UnmodifiedRepo> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "raycast-oss-stats",
  };
  if (options.token) {
    headers["Authorization"] = `Bearer ${options.token}`;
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
  const stars = isRecord(body) ? body["stargazers_count"] : undefined;
  const fullName = isRecord(body) ? body["full_name"] : undefined;
  if (typeof stars !== "number" || typeof fullName !== "string") {
    throw unreadable("GitHub");
  }
  return { modified: true, stars, fullName, etag: response.headers.get("etag") ?? undefined };
}

export async function fetchUnghStars(repo: GitHubRepo, signal?: AbortSignal): Promise<number> {
  const response = await get(`https://ungh.cc/repos/${repo.owner}/${repo.repo}`, "ungh.cc", signal);
  ensureOk(response, "ungh.cc", `No GitHub repository ${repo.owner}/${repo.repo}`);
  const body = await readJson(response, "ungh.cc", signal);
  const repoBody = isRecord(body) ? body["repo"] : undefined;
  const stars = isRecord(repoBody) ? repoBody["stars"] : undefined;
  if (typeof stars !== "number") {
    throw unreadable("ungh.cc");
  }
  return stars;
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
