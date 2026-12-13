import type { Project } from "../projects/types";
import { NotFoundError, RateLimitedError, RequestError } from "../utils/api";
import type { DeadlineSignals } from "../utils/deadline";
import { refreshDownloads } from "./downloads";
import type { MetricTimes, RefreshMode } from "./refresh-policy";
import { checkIsDue } from "./refresh-policy";
import { refreshStars } from "./stars";
import type { BlockedUntil, DownloadsSnapshot, FetchFailure, ProjectStats, StarsSnapshot, StatsChanges } from "./types";

export interface RefreshContext {
  now: number;
  mode: RefreshMode;
  token?: string | undefined;
  blockedUntil: BlockedUntil;
  /** Epoch ms after which no new fetch starts and a fetch still running is stopped; read against the real clock. */
  deadline: number;
}

interface MetricAttempt {
  changes: StatsChanges;
  isRateLimited: boolean;
}

export type MetricRefresher = (
  project: Project,
  previous: ProjectStats | undefined,
  context: RefreshContext,
  signals: DeadlineSignals,
) => Promise<MetricAttempt | undefined>;

export const TOO_LONG = "Took too long";

// The caller cancelled a fetch that was under way; the metric stays as it was so the next run finds it still due.
const CANCELLED: MetricAttempt = { changes: {}, isRateLimited: false };

export const refreshProjectStars: MetricRefresher = async (project, previous, context, signals) => {
  // With a token there is no fallback, so a blocked api.github.com leaves nothing to call.
  const isGitHubBlocked = context.token !== undefined && checkIsBlocked(context.blockedUntil.github, context.now);
  if (
    !project.github ||
    isGitHubBlocked ||
    !checkCanStart(context, signals) ||
    !checkIsDue(metricTimes(previous?.stars, previous?.starsFailure), context.now, context.mode)
  ) {
    return undefined;
  }
  try {
    const stars = await refreshStars(project.github, previous?.stars, context, signals.requests);
    return { changes: { stars, starsFailure: undefined }, isRateLimited: false };
  } catch (error) {
    if (signals.caller?.aborted) return CANCELLED;
    return {
      changes: { starsFailure: toFailure(error, "Could not refresh stars", context.now, signals) },
      isRateLimited: error instanceof RateLimitedError,
    };
  }
};

export const refreshProjectDownloads: MetricRefresher = async (project, previous, context, signals) => {
  if (
    !project.npmPackage ||
    checkIsBlocked(context.blockedUntil.npm, context.now) ||
    !checkCanStart(context, signals) ||
    !checkIsDue(metricTimes(previous?.downloads, previous?.downloadsFailure), context.now, context.mode)
  ) {
    return undefined;
  }
  try {
    const downloads = await refreshDownloads(
      project.npmPackage,
      previous?.downloads,
      context.now,
      undefined,
      signals.requests,
    );
    return { changes: { downloads, downloadsFailure: undefined }, isRateLimited: false };
  } catch (error) {
    if (signals.caller?.aborted) return CANCELLED;
    if (error instanceof RateLimitedError) context.blockedUntil.npm = error.retryAt;
    return {
      changes: { downloadsFailure: toFailure(error, "Could not refresh downloads", context.now, signals) },
      isRateLimited: error instanceof RateLimitedError,
    };
  }
};

export function checkIsBlocked(blockedUntil: number | undefined, now: number): boolean {
  return blockedUntil !== undefined && blockedUntil > now;
}

function metricTimes(
  snapshot: StarsSnapshot | DownloadsSnapshot | undefined,
  failure: FetchFailure | undefined,
): MetricTimes {
  return { fetchedAt: snapshot?.fetchedAt, failedAt: failure?.at, notFound: failure?.notFound };
}

function checkCanStart(context: RefreshContext, signals: DeadlineSignals): boolean {
  return !signals.requests.aborted && Date.now() < context.deadline;
}

function toFailure(error: unknown, fallbackMessage: string, at: number, signals: DeadlineSignals): FetchFailure {
  if (signals.requests.aborted) return { message: TOO_LONG, at };
  const isRequestError =
    error instanceof RequestError || error instanceof NotFoundError || error instanceof RateLimitedError;
  const failure: FetchFailure = { message: isRequestError ? error.message : fallbackMessage, at };
  if (error instanceof NotFoundError) failure.notFound = true;
  return failure;
}
