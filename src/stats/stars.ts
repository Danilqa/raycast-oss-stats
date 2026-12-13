import type { GitHubRepo } from "../projects/types";
import { RateLimitedError, RequestError } from "../utils/api";
import { fetchGitHubRepo, fetchUnghStars } from "./requests";
import type { BlockedUntil, StarsSnapshot } from "./types";

export interface StarsContext {
  now: number;
  token?: string;
  blockedUntil: BlockedUntil;
}

/**
 * Reads the star count from api.github.com, or from ungh.cc while GitHub is rate limiting an anonymous user.
 * A new rate limit is written to `context.blockedUntil.github` so the caller can persist it.
 */
export async function refreshStars(
  repo: GitHubRepo,
  previous: StarsSnapshot | undefined,
  context: StarsContext,
  signal?: AbortSignal,
): Promise<StarsSnapshot> {
  const blockedUntil = context.blockedUntil.github;
  if (blockedUntil === undefined || blockedUntil <= context.now) {
    try {
      return await fetchFromGitHub(repo, previous, context, signal);
    } catch (error) {
      if (!(error instanceof RateLimitedError)) {
        throw error;
      }
      context.blockedUntil.github = error.retryAt;
      if (context.token) {
        throw error;
      }
    }
  } else if (context.token) {
    throw new RateLimitedError("GitHub rate limit reached", blockedUntil);
  }
  return { count: await fetchUnghStars(repo, signal), fetchedAt: context.now, source: "ungh" };
}

async function fetchFromGitHub(
  repo: GitHubRepo,
  previous: StarsSnapshot | undefined,
  context: StarsContext,
  signal: AbortSignal | undefined,
): Promise<StarsSnapshot> {
  const cached = previous?.source === "github" ? previous : undefined;
  const result = await fetchGitHubRepo(repo, { token: context.token, etag: cached?.etag }, signal);
  if (result.modified) {
    return { count: result.stars, fetchedAt: context.now, source: "github", etag: result.etag };
  }
  if (!cached) {
    throw new RequestError("GitHub answered 304 to a request without an etag");
  }
  return { ...cached, fetchedAt: context.now };
}
