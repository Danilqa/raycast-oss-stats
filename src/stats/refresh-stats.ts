import { loadProjects } from "../projects/storage";
import type { Project } from "../projects/types";
import type { DeadlineSignals } from "../utils/deadline";
import { withDeadline } from "../utils/deadline";
import type { MetricRefresher, RefreshContext } from "./refresh-metric";
import { isBlocked, refreshProjectDownloads, refreshProjectStars, TOO_LONG } from "./refresh-metric";
import type { RefreshMode } from "./refresh-policy";
import { REQUEST_BUDGET_MS } from "./refresh-policy";
import { loadStatsStore, saveStatsStore } from "./storage";
import type { BlockedUntil, ProjectStats, StatsStore } from "./types";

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
  signals: DeadlineSignals,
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

function activeBlocks(blockedUntil: BlockedUntil, now: number): BlockedUntil {
  const active: BlockedUntil = {};
  for (const host of ["github", "npm"] as const) {
    if (isBlocked(blockedUntil[host], now)) {
      active[host] = blockedUntil[host];
    }
  }
  return active;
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
