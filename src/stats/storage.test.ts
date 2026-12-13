import { LocalStorage } from "@raycast/api";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadStatsStore, saveStatsStore } from "./storage";
import { StatsStore } from "./types";

const items = vi.hoisted(() => new Map<string, string>());

vi.mock("@raycast/api", () => ({
  LocalStorage: {
    getItem: async (key: string) => items.get(key),
    setItem: async (key: string, value: string) => {
      items.set(key, value);
    },
    removeItem: async (key: string) => {
      items.delete(key);
    },
  },
}));

const KEY = "stats:v1";
const EMPTY: StatsStore = { projects: {}, blockedUntil: {} };

beforeEach(() => {
  items.clear();
});

describe("loadStatsStore", () => {
  it("returns an empty store when nothing is stored", async () => {
    expect(await loadStatsStore()).toEqual(EMPTY);
  });

  it.each([
    ["not JSON", "{not json"],
    ["a list", "[]"],
    ["null", "null"],
    ["missing projects", JSON.stringify({ blockedUntil: {} })],
    ["projects as a list", JSON.stringify({ projects: [], blockedUntil: {} })],
  ])("returns an empty store when the stored value is %s", async (_, value) => {
    await LocalStorage.setItem(KEY, value);
    expect(await loadStatsStore()).toEqual(EMPTY);
  });

  it("defaults a missing blockedUntil to none", async () => {
    await LocalStorage.setItem(KEY, JSON.stringify({ projects: { "npm:react": {} } }));
    expect(await loadStatsStore()).toEqual({ projects: { "npm:react": {} }, blockedUntil: {} });
  });
});

describe("saveStatsStore", () => {
  it("round trips through loadStatsStore", async () => {
    const store: StatsStore = {
      projects: {
        "npm:react": {
          stars: { count: 10, fetchedAt: 1, source: "github", etag: '"e"' },
          downloads: { years: { "2025": { downloads: 5, final: true } }, fetchedAt: 2 },
          downloadsFailure: { message: "npm answered 500", at: 3 },
        },
      },
      blockedUntil: { npm: 4 },
    };

    await saveStatsStore(store);

    expect(JSON.parse(items.get(KEY) ?? "")).toEqual(store);
    expect(await loadStatsStore()).toEqual(store);
  });
});
