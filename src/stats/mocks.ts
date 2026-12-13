import { expect } from "vitest";
import { parseStatsStore } from "./stored-stats";
import type { StatsStore } from "./types";

export function readSavedStats(items: Map<string, string>): StatsStore {
  const saved: unknown = JSON.parse(items.get("stats:v1") ?? "null");
  const store = parseStatsStore(saved);
  if (store === undefined) {
    throw new Error("No stats store was saved");
  }
  expect(saved, "the saved store reads back whole").toStrictEqual(store);
  return store;
}
