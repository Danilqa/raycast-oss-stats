import { describe, expect, it } from "vitest";
import type { Project } from "../projects/types";
import { formatTimestamp } from "../utils/date-time";
import { HOUR_MS } from "../utils/date-time";
import type { ProjectRow } from "./project-rows";
import { toProjectRows, toStatsSummary } from "./project-rows";
import type { DownloadsSnapshot, ProjectStats, StarsSnapshot, StatsStore } from "./types";

const NOW = Date.UTC(2026, 11, 13, 12, 0);
const EARLIER = NOW - 12 * HOUR_MS;

const BOTH: Project = {
  id: "npm:node-file-router",
  name: "node-file-router",
  npmPackage: "node-file-router",
  github: { owner: "Danilqa", repo: "node-file-router" },
  addedAt: 1,
};
const NPM_ONLY: Project = { id: "npm:left-pad", name: "left-pad", npmPackage: "left-pad", addedAt: 1 };
const GITHUB_ONLY: Project = {
  id: "github:danilqa/dotfiles",
  name: "dotfiles",
  github: { owner: "Danilqa", repo: "dotfiles" },
  addedAt: 1,
};
const SCOPED: Project = { id: "npm:@raycast/api", name: "@raycast/api", npmPackage: "@raycast/api", addedAt: 1 };

function stars(count: number, source: StarsSnapshot["source"] = "github"): StarsSnapshot {
  return { count, fetchedAt: EARLIER, source };
}

function downloads(...perYear: number[]): DownloadsSnapshot {
  const years = Object.fromEntries(perYear.map((count, i) => [String(2024 + i), { downloads: count, final: false }]));
  return { years, fetchedAt: EARLIER };
}

function firstRow(projects: Project[], statsStore: StatsStore): ProjectRow {
  const [row] = toProjectRows(projects, statsStore);
  if (row === undefined) throw new Error("No row");
  return row;
}

function store(projects: Record<string, ProjectStats>): StatsStore {
  return { projects, blockedUntil: {} };
}

describe("toProjectRows", () => {
  it("shows stars and all-time downloads for a project with both", () => {
    const row = firstRow([BOTH], store({ [BOTH.id]: { stars: stars(207), downloads: downloads(88, 90000) } }));

    expect(row).toEqual({
      project: BOTH,
      title: "node-file-router",
      stars: { text: "207", tooltip: "207 stars on GitHub" },
      downloads: { text: "90.1K", tooltip: "90,088 all-time npm downloads" },
      repoUrl: "https://github.com/Danilqa/node-file-router",
      npmUrl: "https://www.npmjs.com/package/node-file-router",
    });
  });

  it("leaves out stars and the repository link for a project without a repository", () => {
    const row = firstRow([NPM_ONLY], store({ [NPM_ONLY.id]: { downloads: downloads(1) } }));

    expect(row.stars).toBeUndefined();
    expect(row.repoUrl).toBeUndefined();
    expect(row.downloads).toEqual({ text: "1", tooltip: "1 all-time npm download" });
  });

  it("leaves out downloads and the npm link for a project without a package", () => {
    const row = firstRow([GITHUB_ONLY], store({ [GITHUB_ONLY.id]: { stars: stars(1) } }));

    expect(row.title).toBe("dotfiles");
    expect(row.downloads).toBeUndefined();
    expect(row.npmUrl).toBeUndefined();
    expect(row.stars).toEqual({ text: "1", tooltip: "1 star on GitHub" });
  });

  it("shows a dash for metrics never fetched", () => {
    const row = firstRow([BOTH], store({}));

    expect(row.stars).toEqual({ text: "—", tooltip: "Not loaded yet" });
    expect(row.downloads).toEqual({ text: "—", tooltip: "Not loaded yet" });
    expect(row.staleNote).toBeUndefined();
  });

  it("names ungh.cc as the source of stars read from it", () => {
    const row = firstRow([GITHUB_ONLY], store({ [GITHUB_ONLY.id]: { stars: stars(1204331, "ungh") } }));

    expect(row.stars).toEqual({ text: "1.2M", tooltip: "1,204,331 stars on GitHub (via ungh.cc)" });
  });

  it("titles a scoped package without its scope and links its npm page", () => {
    const row = firstRow([SCOPED], store({}));

    expect(row.title).toBe("api");
    expect(row.npmUrl).toBe("https://www.npmjs.com/package/@raycast/api");
  });

  it("titles rows that would share a short title by their full names and leaves the others short", () => {
    const scoped = (name: string): Project => ({ id: `npm:${name}`, name, npmPackage: name, addedAt: 1 });

    const rows = toProjectRows([scoped("@a/utils"), SCOPED, scoped("@b/utils")], store({}));

    expect(rows.map((row) => row.title)).toEqual(["@a/utils", "api", "@b/utils"]);
  });

  it("counts a repository named like a scoped package's short title as a clash, whatever the case", () => {
    const repo: Project = { id: "github:o/utils", name: "Utils", github: { owner: "o", repo: "Utils" }, addedAt: 1 };
    const scoped: Project = { id: "npm:@a/utils", name: "@a/utils", npmPackage: "@a/utils", addedAt: 1 };

    const rows = toProjectRows([repo, scoped], store({}));

    expect(rows.map((row) => row.title)).toEqual(["Utils", "@a/utils"]);
  });

  it("says what failed, why and when the shown numbers are from", () => {
    const row = firstRow(
      [BOTH],
      store({
        [BOTH.id]: {
          stars: stars(207),
          starsFailure: { message: "GitHub rate limit reached", at: NOW },
          downloads: downloads(5),
        },
      }),
    );

    expect(row.stars?.text).toBe("207");
    expect(row.staleNote).toBe(`Stars are from ${formatTimestamp(EARLIER)}. GitHub rate limit reached.`);
  });

  it("says a metric never loaded when its only attempt failed", () => {
    const row = firstRow(
      [NPM_ONLY],
      store({ [NPM_ONLY.id]: { downloadsFailure: { message: "npm didn't respond", at: NOW } } }),
    );

    expect(row.downloads).toEqual({ text: "—", tooltip: "Not loaded yet" });
    expect(row.staleNote).toBe("Downloads didn't load. npm didn't respond.");
  });

  it("describes both failures when both metrics failed", () => {
    const row = firstRow(
      [BOTH],
      store({
        [BOTH.id]: {
          starsFailure: { message: "GitHub returned an error (500)", at: NOW },
          downloads: downloads(5),
          downloadsFailure: { message: "npm returned an error (503)", at: NOW },
        },
      }),
    );

    expect(row.staleNote).toBe(
      "Stars didn't load. GitHub returned an error (500). " +
        `Downloads are from ${formatTimestamp(EARLIER)}. npm returned an error (503).`,
    );
  });

  it("describes both failures when neither metric has loaded", () => {
    const row = firstRow(
      [BOTH],
      store({
        [BOTH.id]: {
          starsFailure: { message: "GitHub didn't respond", at: NOW },
          downloadsFailure: { message: "Took too long", at: NOW },
        },
      }),
    );

    expect(row.staleNote).toBe("Stars didn't load. GitHub didn't respond. Downloads didn't load. Took too long.");
  });

  it("describes both failures when both metrics show older numbers", () => {
    const row = firstRow(
      [BOTH],
      store({
        [BOTH.id]: {
          stars: stars(207),
          starsFailure: { message: "GitHub rate limit reached", at: NOW },
          downloads: downloads(5),
          downloadsFailure: { message: "npm rate limit reached", at: NOW },
        },
      }),
    );

    expect(row.staleNote).toBe(
      `Stars are from ${formatTimestamp(EARLIER)}. GitHub rate limit reached. ` +
        `Downloads are from ${formatTimestamp(EARLIER)}. npm rate limit reached.`,
    );
  });

  it("adds no second full stop to a reason that already ends with one", () => {
    const row = firstRow(
      [BOTH],
      store({
        [BOTH.id]: {
          stars: stars(207),
          starsFailure: { message: "GitHub is down.", at: NOW },
          downloadsFailure: { message: "npm is down.", at: NOW },
        },
      }),
    );

    expect(row.staleNote).toBe(
      `Stars are from ${formatTimestamp(EARLIER)}. GitHub is down. Downloads didn't load. npm is down.`,
    );
  });

  it("ignores a failure of a metric the project no longer has", () => {
    const row = firstRow(
      [NPM_ONLY],
      store({ [NPM_ONLY.id]: { starsFailure: { message: "No GitHub repository o/r", at: NOW, notFound: true } } }),
    );

    expect(row.staleNote).toBeUndefined();
  });

  it("keeps the order of the project list", () => {
    const rows = toProjectRows([GITHUB_ONLY, BOTH, NPM_ONLY], store({}));

    expect(rows.map((row) => row.project.id)).toEqual([GITHUB_ONLY.id, BOTH.id, NPM_ONLY.id]);
  });
});

describe("toStatsSummary", () => {
  it("joins stars and downloads in the row format", () => {
    expect(toStatsSummary(BOTH, { stars: stars(207), downloads: downloads(88, 90000) })).toBe("★ 207 · ↓ 90.1K");
  });

  it("shows only the metrics the project has", () => {
    expect(toStatsSummary(GITHUB_ONLY, { stars: stars(207) })).toBe("★ 207");
    expect(toStatsSummary(NPM_ONLY, { downloads: downloads(5) })).toBe("↓ 5");
  });

  it("names a metric whose first fetch failed after the loaded ones", () => {
    const tookTooLong = { message: "Took too long", at: NOW };

    expect(toStatsSummary(BOTH, { stars: stars(207), downloadsFailure: tookTooLong })).toBe(
      "★ 207 · downloads not loaded yet",
    );
    expect(toStatsSummary(BOTH, { starsFailure: tookTooLong, downloads: downloads(5) })).toBe(
      "↓ 5 · stars not loaded yet",
    );
    expect(toStatsSummary(BOTH, { starsFailure: tookTooLong, downloadsFailure: tookTooLong })).toBe(
      "stars not loaded yet · downloads not loaded yet",
    );
  });

  it("names a metric that was not fetched at all, such as while its host is rate limited", () => {
    expect(toStatsSummary(BOTH, { stars: stars(207) })).toBe("★ 207 · downloads not loaded yet");
  });
});
