import { loadProjects } from "../projects/storage";
import type { Project } from "../projects/types";
import { refreshDownloads } from "./downloads";
import type { RefreshMode } from "./refresh-policy";
import { isDue, REQUEST_BUDGET_MS } from "./refresh-policy";
import { NotFoundError, RateLimitedError, RequestError } from "./requests";
import { refreshStars } from "./stars";
import { loadStatsStore, saveStatsStore } from "./storage";
import type { BlockedUntil, FetchFailure, ProjectStats, StatsStore } from "./types";

export interface RefreshContext {
  now: number;
  mode: RefreshMode;
  token?: string;
  blockedUntil: BlockedUntil;
  /** Epoch ms after which no new fetch starts and a fetch still running is stopped; read against the real clock. */
  deadline: number;
}

/** The fields of one metric this attempt changed; an `undefined` value removes the field. */
interface MetricAttempt {
  changes: ProjectStats;
  rateLimited: boolean;
}

// The caller cancelled a fetch that was under way; the metric stays as it was so the next run finds it still due.
const CANCELLED: MetricAttempt = { changes: {}, rateLimited: false };

const TOO_LONG = "Took too long";

/**
 * `caller` is the signal the caller passed; `requests` also aborts at the deadline. They are kept apart because
 * a cancelled fetch stays due, while one stopped at the deadline is a failure, so a slow network is not retried
 * on every poll.
 */
interface RunSignals {
  caller: AbortSignal | undefined;
  requests: AbortSignal;
}

type MetricRefresher = (
  project: Project,
  previous: ProjectStats | undefined,
  context: RefreshContext,
  signals: RunSignals,
) => Promise<MetricAttempt | undefined>;

/** Refreshes whichever metrics of one project are due, without reading or writing the store. */
export async function refreshProjectStats(
  project: Project,
  previous: ProjectStats | undefined,
  context: RefreshContext,
  signal?: AbortSignal,
): Promise<ProjectStats> {
  const attempts = await withDeadline(context.deadline, signal, (signals) =>
    Promise.all([
      refreshProjectStars(project, previous, context, signals),
      refreshProjectDownloads(project, previous, context, signals),
    ]),
  );
  return applyChanges(
    previous,
    attempts.map((attempt) => attempt?.changes),
  );
}

export async function refreshStats(
  projects: Project[],
  options: { mode: RefreshMode; token?: string; signal?: AbortSignal },
): Promise<{ store: StatsStore; attempted: number }> {
  const now = Date.now();
  const loaded = await loadStatsStore();
  const initialBlocks = activeBlocks(loaded.blockedUntil, now);
  const context: RefreshContext = {
    now,
    mode: options.mode,
    token: options.token,
    blockedUntil: { ...initialBlocks },
    deadline: now + REQUEST_BUDGET_MS,
  };

  const [starsChanges, downloadsChanges] = await withDeadline(context.deadline, options.signal, (signals) =>
    Promise.all([
      runPass(projects, loaded, context, signals, refreshProjectStars),
      runPass(projects, loaded, context, signals, refreshProjectDownloads),
    ]),
  );
  const attempted = starsChanges.size + downloadsChanges.size;
  if (attempted === 0) {
    return { store: { ...loaded, blockedUntil: initialBlocks }, attempted };
  }

  // Another entry point may have saved while this run was fetching, so merge into what is stored now
  // and prune against the project list as it is now, not the one this run started with.
  const [latest, storedProjects] = await Promise.all([loadStatsStore(), loadProjects()]);
  const store: StatsStore = { projects: {}, blockedUntil: activeBlocks(latest.blockedUntil, now) };
  for (const host of ["github", "npm"] as const) {
    if (context.blockedUntil[host] !== initialBlocks[host]) {
      store.blockedUntil[host] = context.blockedUntil[host];
    }
  }
  for (const { id } of storedProjects) {
    const changes = [starsChanges.get(id), downloadsChanges.get(id)];
    const stats = applyChanges(latest.projects[id], changes);
    if (latest.projects[id] || Object.keys(stats).length > 0) {
      store.projects[id] = stats;
    }
  }
  await saveStatsStore(store);
  return { store, attempted };
}

/** Goes through the projects one at a time, so requests to one host never overlap. */
async function runPass(
  projects: Project[],
  store: StatsStore,
  context: RefreshContext,
  signals: RunSignals,
  refreshMetric: MetricRefresher,
): Promise<Map<string, ProjectStats>> {
  const changes = new Map<string, ProjectStats>();
  for (const project of projects) {
    const attempt = await refreshMetric(project, store.projects[project.id], context, signals);
    if (!attempt) {
      continue;
    }
    changes.set(project.id, attempt.changes);
    if (attempt.rateLimited) {
      break;
    }
  }
  return changes;
}

const refreshProjectStars: MetricRefresher = async (project, previous, context, signals) => {
  // With a token there is no fallback, so a blocked api.github.com leaves nothing to call.
  const githubBlocked = context.token !== undefined && isBlocked(context.blockedUntil.github, context.now);
  if (
    !project.github ||
    githubBlocked ||
    !canStart(context, signals) ||
    !isDue(metricTimes(previous?.stars, previous?.starsFailure), context.now, context.mode)
  ) {
    return undefined;
  }
  try {
    const stars = await refreshStars(project.github, previous?.stars, context, signals.requests);
    return { changes: { stars, starsFailure: undefined }, rateLimited: false };
  } catch (error) {
    if (signals.caller?.aborted) {
      return CANCELLED;
    }
    return {
      changes: { starsFailure: toFailure(error, "Could not refresh stars", context.now, signals) },
      rateLimited: error instanceof RateLimitedError,
    };
  }
};

const refreshProjectDownloads: MetricRefresher = async (project, previous, context, signals) => {
  if (
    !project.npmPackage ||
    isBlocked(context.blockedUntil.npm, context.now) ||
    !canStart(context, signals) ||
    !isDue(metricTimes(previous?.downloads, previous?.downloadsFailure), context.now, context.mode)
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
    return { changes: { downloads, downloadsFailure: undefined }, rateLimited: false };
  } catch (error) {
    if (signals.caller?.aborted) {
      return CANCELLED;
    }
    if (error instanceof RateLimitedError) {
      context.blockedUntil.npm = error.retryAt;
    }
    return {
      changes: { downloadsFailure: toFailure(error, "Could not refresh downloads", context.now, signals) },
      rateLimited: error instanceof RateLimitedError,
    };
  }
};

/** Runs `work` with signals that abort when the caller's does or when the deadline passes. */
async function withDeadline<T>(
  deadline: number,
  caller: AbortSignal | undefined,
  work: (signals: RunSignals) => Promise<T>,
): Promise<T> {
  const budget = new AbortController();
  // A plain timer rather than AbortSignal.timeout, which test fake timers cannot advance.
  const timer = setTimeout(() => budget.abort(new Error(TOO_LONG)), Math.max(0, deadline - Date.now()));
  try {
    return await work({ caller, requests: caller ? AbortSignal.any([caller, budget.signal]) : budget.signal });
  } finally {
    clearTimeout(timer);
  }
}

function metricTimes(snapshot: { fetchedAt: number } | undefined, failure: FetchFailure | undefined) {
  return { fetchedAt: snapshot?.fetchedAt, failedAt: failure?.at, notFound: failure?.notFound };
}

function canStart(context: RefreshContext, signals: RunSignals): boolean {
  return !signals.requests.aborted && Date.now() < context.deadline;
}

function isBlocked(blockedUntil: number | undefined, now: number): boolean {
  return blockedUntil !== undefined && blockedUntil > now;
}

function activeBlocks(blockedUntil: BlockedUntil, now: number): BlockedUntil {
  const active: BlockedUntil = {};
  for (const host of ["github", "npm"] as const) {
    if (isBlocked(blockedUntil[host], now)) {
      active[host] = blockedUntil[host];
    }
  }
  return active;
}

function toFailure(error: unknown, fallbackMessage: string, at: number, signals: RunSignals): FetchFailure {
  if (signals.requests.aborted) {
    return { message: TOO_LONG, at };
  }
  const isRequestError =
    error instanceof RequestError || error instanceof NotFoundError || error instanceof RateLimitedError;
  const failure: FetchFailure = { message: isRequestError ? error.message : fallbackMessage, at };
  if (error instanceof NotFoundError) {
    failure.notFound = true;
  }
  return failure;
}

function applyChanges(stats: ProjectStats | undefined, changes: (ProjectStats | undefined)[]): ProjectStats {
  const merged: ProjectStats = Object.assign({}, stats, ...changes);
  for (const key of Object.keys(merged) as (keyof ProjectStats)[]) {
    if (merged[key] === undefined) {
      delete merged[key];
    }
  }
  return merged;
}
