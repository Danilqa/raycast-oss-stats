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
  token?: string;
  etag?: string;
}

interface ModifiedRepo {
  modified: true;
  stars: number;
  fullName: string;
  etag?: string;
}

interface UnmodifiedRepo {
  modified: false;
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
