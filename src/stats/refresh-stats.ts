import { loadProjects } from "../projects/storage";
import type { Project } from "../projects/types";
import type { DeadlineSignals } from "../utils/deadline";
import { withDeadline } from "../utils/deadline";
import type { MetricRefresher, RefreshContext } from "./refresh-metric";
import { isBlocked, refreshProjectDownloads, refreshProjectStars, TOO_LONG } from "./refresh-metric";
import type { RefreshMode } from "./refresh-policy";
import { REQUEST_BUDGET_MS } from "./refresh-policy";
import { loadStatsStore, saveStatsStore } from "./storage";
import type { BlockedUntil, ProjectStats, StatsChanges, StatsStore } from "./types";

/** Refreshes whichever metrics of one project are due, without reading or writing the store. */
export async function refreshProjectStats(
  project: Project,
  previous: ProjectStats | undefined,
  context: RefreshContext,
  signal?: AbortSignal,
): Promise<ProjectStats> {
  const attempts = await withDeadline(context.deadline, signal, TOO_LONG, (signals) =>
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

interface RefreshOptions {
  mode: RefreshMode;
  token?: string | undefined;
  signal?: AbortSignal;
}

interface RefreshedStats {
  store: StatsStore;
  attempted: number;
}

export async function refreshStats(projects: Project[], options: RefreshOptions): Promise<RefreshedStats> {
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

  const [starsChanges, downloadsChanges] = await withDeadline(context.deadline, options.signal, TOO_LONG, (signals) =>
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
    const blockedUntil = context.blockedUntil[host];
    if (blockedUntil !== undefined && blockedUntil !== initialBlocks[host]) {
      store.blockedUntil[host] = blockedUntil;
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
  signals: DeadlineSignals,
  refreshMetric: MetricRefresher,
): Promise<Map<string, StatsChanges>> {
  const changes = new Map<string, StatsChanges>();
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

function activeBlocks(blockedUntil: BlockedUntil, now: number): BlockedUntil {
  const active: BlockedUntil = {};
  for (const host of ["github", "npm"] as const) {
    const until = blockedUntil[host];
    if (until !== undefined && isBlocked(until, now)) {
      active[host] = until;
    }
  }
  return active;
}

function applyChanges(stats: ProjectStats | undefined, changes: (StatsChanges | undefined)[]): ProjectStats {
  const merged = changes.reduce<StatsChanges>((all, change) => ({ ...all, ...change }), { ...stats });
  const applied: ProjectStats = {};
  if (merged.stars !== undefined) {
    applied.stars = merged.stars;
  }
  if (merged.starsFailure !== undefined) {
    applied.starsFailure = merged.starsFailure;
  }
  if (merged.downloads !== undefined) {
    applied.downloads = merged.downloads;
  }
  if (merged.downloadsFailure !== undefined) {
    applied.downloadsFailure = merged.downloadsFailure;
  }
  return applied;
}
