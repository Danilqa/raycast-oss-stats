import { LocalStorage } from "@raycast/api";
import type { BlockedUntil, ProjectStats, StatsStore } from "./types";

const STATS_KEY = "stats:v1";

export async function loadStatsStore(): Promise<StatsStore> {
  const stored = await LocalStorage.getItem<string>(STATS_KEY);
  if (stored === undefined) {
    return emptyStore();
  }
  try {
    const store: unknown = JSON.parse(stored);
    if (!isRecord(store) || !isRecord(store.projects)) {
      return emptyStore();
    }
    return {
      projects: store.projects as StatsStore["projects"],
      blockedUntil: isRecord(store.blockedUntil) ? store.blockedUntil : {},
    };
  } catch {
    return emptyStore();
  }
}

export async function saveStatsStore(store: StatsStore): Promise<void> {
  await LocalStorage.setItem(STATS_KEY, JSON.stringify(store));
}

/**
 * Writes one project's stats, and the hosts its fetch newly blocked, into the store as it is now,
 * so whatever another entry point saved meanwhile is kept.
 */
export async function saveProjectStats(id: string, stats: ProjectStats, newBlocks: BlockedUntil): Promise<void> {
  const store = await loadStatsStore();
  store.projects[id] = stats;
  for (const host of ["github", "npm"] as const) {
    const blockedUntil = newBlocks[host];
    if (blockedUntil !== undefined) {
      store.blockedUntil[host] = blockedUntil;
    }
  }
  await saveStatsStore(store);
}

export async function removeProjectStats(id: string): Promise<void> {
  const store = await loadStatsStore();
  if (!(id in store.projects)) {
    return;
  }
  delete store.projects[id];
  await saveStatsStore(store);
}

function emptyStore(): StatsStore {
  return { projects: {}, blockedUntil: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
