import { LocalStorage } from "@raycast/api";
import { StatsStore } from "./types";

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

function emptyStore(): StatsStore {
  return { projects: {}, blockedUntil: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
