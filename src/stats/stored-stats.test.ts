import { describe, expect, it } from "vitest";
import { parseStatsStore } from "./stored-stats";
import type { StatsStore } from "./types";

const FULL: StatsStore = {
  projects: {
    "npm:react": {
      stars: { count: 10, fetchedAt: 1, source: "github", etag: '"e"' },
      starsFailure: { message: "GitHub returned an error (500)", at: 2 },
      downloads: {
        years: { "2025": { downloads: 5, final: true }, "2026": { downloads: 7, final: false } },
        fetchedAt: 3,
      },
      downloadsFailure: { message: 'No npm package named "react"', at: 4, notFound: true },
    },
    "github:o/r": { stars: { count: 1, fetchedAt: 5, source: "ungh" } },
    "npm:new": {},
  },
  blockedUntil: { github: 6, npm: 7 },
};

describe("parseStatsStore", () => {
  it("keeps every field a saved store has", () => {
    expect(parseStatsStore(JSON.parse(JSON.stringify(FULL)))).toStrictEqual(FULL);
  });

  it.each([
    ["not an object", "stats"],
    ["null", null],
    ["a list", []],
    ["missing projects", { blockedUntil: {} }],
    ["projects as a list", { projects: [], blockedUntil: {} }],
  ])("reads nothing when the value is %s", (_, value) => {
    expect(parseStatsStore(value)).toBeUndefined();
  });

  it("drops a project entry that is not an object", () => {
    const value = { projects: { "npm:a": null, "npm:b": "stale", "npm:c": [], "npm:d": {} }, blockedUntil: {} };

    expect(parseStatsStore(value)).toStrictEqual({ projects: { "npm:d": {} }, blockedUntil: {} });
  });

  it("drops a malformed metric and keeps the rest of its entry", () => {
    const downloads = { years: { "2025": { downloads: 5, final: true } }, fetchedAt: 3 };
    const value = {
      projects: { "npm:react": { stars: { count: "10", fetchedAt: 1, source: "github" }, downloads } },
    };

    expect(parseStatsStore(value)).toStrictEqual({ projects: { "npm:react": { downloads } }, blockedUntil: {} });
  });

  it.each([
    ["an unknown source", { count: 1, fetchedAt: 1, source: "gitlab" }],
    ["no fetch time", { count: 1, source: "github" }],
    ["a list", [1]],
  ])("drops stars with %s", (_, stars) => {
    expect(parseStatsStore({ projects: { "npm:a": { stars } } })?.projects["npm:a"]).toStrictEqual({});
  });

  it("drops an etag that is not text and keeps the stars", () => {
    const stars = { count: 1, fetchedAt: 1, source: "github", etag: 5 };

    expect(parseStatsStore({ projects: { "npm:a": { stars } } })?.projects["npm:a"]).toStrictEqual({
      stars: { count: 1, fetchedAt: 1, source: "github" },
    });
  });

  it.each([
    ["a year without its count", { years: { "2025": { final: true } }, fetchedAt: 1 }],
    ["a year that is not an object", { years: { "2025": 5 }, fetchedAt: 1 }],
    ["years as a list", { years: [], fetchedAt: 1 }],
    ["no fetch time", { years: {} }],
  ])("drops downloads with %s rather than show a smaller total", (_, downloads) => {
    expect(parseStatsStore({ projects: { "npm:a": { downloads } } })?.projects["npm:a"]).toStrictEqual({});
  });

  it.each([
    ["no message", { at: 1 }],
    ["no time", { message: "npm returned an error (500)" }],
  ])("drops a failure with %s", (_, failure) => {
    const value = { projects: { "npm:a": { starsFailure: failure, downloadsFailure: failure } } };

    expect(parseStatsStore(value)?.projects["npm:a"]).toStrictEqual({});
  });

  it("keeps notFound only when it is true", () => {
    const value = { projects: { "npm:a": { downloadsFailure: { message: "m", at: 1, notFound: "yes" } } } };

    expect(parseStatsStore(value)?.projects["npm:a"]).toStrictEqual({ downloadsFailure: { message: "m", at: 1 } });
  });

  it("keeps only the blocks that are times", () => {
    const value = { projects: {}, blockedUntil: { github: "soon", npm: 7, gitlab: 8 } };

    expect(parseStatsStore(value)).toStrictEqual({ projects: {}, blockedUntil: { npm: 7 } });
  });

  it.each([
    ["missing", undefined],
    ["a list", [1]],
  ])("reads no blocks when blockedUntil is %s", (_, blockedUntil) => {
    expect(parseStatsStore({ projects: {}, blockedUntil })).toStrictEqual({ projects: {}, blockedUntil: {} });
  });
});
