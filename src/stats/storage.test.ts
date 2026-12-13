import { LocalStorage } from "@raycast/api";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadStatsStore, removeProjectStats, saveProjectStats, saveStatsStore } from "./storage";
import type { ProjectStats, StatsStore } from "./types";

const items = vi.hoisted(() => new Map<string, string>());

vi.mock("@raycast/api", async () => {
  const { makeLocalStorage } = await import("../utils/mocks");
  return { LocalStorage: makeLocalStorage(items) };
});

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

  it("reads a malformed entry as no stats instead of trusting it", async () => {
    const downloads = { years: { "2025": { downloads: 5, final: true } }, fetchedAt: 2 };
    await LocalStorage.setItem(
      KEY,
      JSON.stringify({
        projects: { "npm:react": { stars: { count: "many" }, downloads }, "npm:vue": null },
        blockedUntil: { npm: "later" },
      }),
    );

    expect(await loadStatsStore()).toStrictEqual({ projects: { "npm:react": { downloads } }, blockedUntil: {} });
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
          downloadsFailure: { message: "npm returned an error (500)", at: 3 },
        },
      },
      blockedUntil: { npm: 4 },
    };

    await saveStatsStore(store);

    expect(JSON.parse(items.get(KEY) ?? "")).toEqual(store);
    expect(await loadStatsStore()).toEqual(store);
  });
});

describe("saveProjectStats", () => {
  const STATS: ProjectStats = { stars: { count: 207, fetchedAt: 5, source: "ungh" } };

  it("writes one entry and leaves the other entries and blocks as they are", async () => {
    const other: ProjectStats = { downloads: { years: {}, fetchedAt: 1 } };
    await saveStatsStore({ projects: { "npm:other": other }, blockedUntil: { npm: 9 } });

    await saveProjectStats("npm:new", STATS, {});

    expect(await loadStatsStore()).toEqual({
      projects: { "npm:other": other, "npm:new": STATS },
      blockedUntil: { npm: 9 },
    });
  });

  it("sets only the blocks it is given", async () => {
    await saveStatsStore({ projects: {}, blockedUntil: { npm: 9, github: 3 } });

    await saveProjectStats("npm:new", STATS, { github: 20 });

    expect((await loadStatsStore()).blockedUntil).toEqual({ npm: 9, github: 20 });
  });

  it("ignores a host given without a value", async () => {
    await saveStatsStore({ projects: {}, blockedUntil: { npm: 9 } });

    await saveProjectStats("npm:new", STATS, { npm: undefined });

    expect((await loadStatsStore()).blockedUntil).toEqual({ npm: 9 });
  });
});

describe("removeProjectStats", () => {
  it("drops one entry and keeps the rest", async () => {
    const kept: ProjectStats = { downloads: { years: {}, fetchedAt: 1 } };
    await saveStatsStore({ projects: { "npm:gone": {}, "npm:kept": kept }, blockedUntil: { npm: 9 } });

    await removeProjectStats("npm:gone");

    expect(await loadStatsStore()).toEqual({ projects: { "npm:kept": kept }, blockedUntil: { npm: 9 } });
  });

  it("writes nothing when there is no entry", async () => {
    await removeProjectStats("npm:missing");

    expect(items.has(KEY)).toBe(false);
  });
});
