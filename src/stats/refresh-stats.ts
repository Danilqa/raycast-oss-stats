import { loadProjects } from "../projects/storage";
import { Project } from "../projects/types";
import { refreshDownloads } from "./downloads";
import { isDue, RefreshMode, REQUEST_BUDGET_MS } from "./refresh-policy";
import { NotFoundError, RateLimitedError, RequestError } from "./requests";
import { refreshStars } from "./stars";
import { loadStatsStore, saveStatsStore } from "./storage";
import { BlockedUntil, FetchFailure, ProjectStats, StatsStore } from "./types";

export type RefreshContext = {
  now: number;
  mode: RefreshMode;
  token?: string;
  blockedUntil: BlockedUntil;
  /** Epoch ms after which no new fetch starts; read against the real clock. */
  deadline: number;
};

/** The fields of one metric this attempt changed; an `undefined` value removes the field. */
type MetricAttempt = { changes: ProjectStats; rateLimited: boolean };

// The caller cancelled a fetch that was under way; the metric stays as it was so the next run finds it still due.
const CANCELLED: MetricAttempt = { changes: {}, rateLimited: false };

type MetricRefresher = (
  project: Project,
  previous: ProjectStats | undefined,
  context: RefreshContext,
  signal: AbortSignal | undefined,
) => Promise<MetricAttempt | undefined>;

/** Refreshes whichever metrics of one project are due, without reading or writing the store. */
export async function refreshProjectStats(
  project: Project,
  previous: ProjectStats | undefined,
  context: RefreshContext,
  signal?: AbortSignal,
): Promise<ProjectStats> {
  const attempts = await Promise.all([
    refreshProjectStars(project, previous, context, signal),
    refreshProjectDownloads(project, previous, context, signal),
  ]);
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

  const [starsChanges, downloadsChanges] = await Promise.all([
    runPass(projects, loaded, context, options.signal, refreshProjectStars),
    runPass(projects, loaded, context, options.signal, refreshProjectDownloads),
  ]);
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
  signal: AbortSignal | undefined,
  refreshMetric: MetricRefresher,
): Promise<Map<string, ProjectStats>> {
  const changes = new Map<string, ProjectStats>();
  for (const project of projects) {
    const attempt = await refreshMetric(project, store.projects[project.id], context, signal);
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

const refreshProjectStars: MetricRefresher = async (project, previous, context, signal) => {
  // With a token there is no fallback, so a blocked api.github.com leaves nothing to call.
  const githubBlocked = context.token !== undefined && isBlocked(context.blockedUntil.github, context.now);
  if (
    !project.github ||
    githubBlocked ||
    !canStart(context, signal) ||
    !isDue({ fetchedAt: previous?.stars?.fetchedAt, failedAt: previous?.starsFailure?.at }, context.now, context.mode)
  ) {
    return undefined;
  }
  try {
    const stars = await refreshStars(project.github, previous?.stars, context, signal);
    return { changes: { stars, starsFailure: undefined }, rateLimited: false };
  } catch (error) {
    if (signal?.aborted) {
      return CANCELLED;
    }
    return {
      changes: { starsFailure: toFailure(error, "Could not refresh stars", context.now) },
      rateLimited: error instanceof RateLimitedError,
    };
  }
};

const refreshProjectDownloads: MetricRefresher = async (project, previous, context, signal) => {
  if (
    !project.npmPackage ||
    isBlocked(context.blockedUntil.npm, context.now) ||
    !canStart(context, signal) ||
    !isDue(
      { fetchedAt: previous?.downloads?.fetchedAt, failedAt: previous?.downloadsFailure?.at },
      context.now,
      context.mode,
    )
  ) {
    return undefined;
  }
  try {
    const downloads = await refreshDownloads(project.npmPackage, previous?.downloads, context.now, undefined, signal);
    return { changes: { downloads, downloadsFailure: undefined }, rateLimited: false };
  } catch (error) {
    if (signal?.aborted) {
      return CANCELLED;
    }
    if (error instanceof RateLimitedError) {
      context.blockedUntil.npm = error.retryAt;
    }
    return {
      changes: { downloadsFailure: toFailure(error, "Could not refresh downloads", context.now) },
      rateLimited: error instanceof RateLimitedError,
    };
  }
};

function canStart(context: RefreshContext, signal: AbortSignal | undefined): boolean {
  return !signal?.aborted && Date.now() < context.deadline;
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

function toFailure(error: unknown, fallbackMessage: string, at: number): FetchFailure {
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
