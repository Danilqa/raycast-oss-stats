import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_PROJECTS } from "../projects/constants";
import { makeNpmProject } from "../projects/mocks";
import { fetchLatestManifest, fetchRepoPackageJson } from "../projects/requests";
import { DuplicateProjectError, ProjectLimitError } from "../projects/storage";
import type { Project } from "../projects/types";
import { NotFoundError, RateLimitedError } from "../utils/api";
import { toError } from "../utils/error";
import { addTrackedProject } from "./add-tracked-project";
import { readSavedStats } from "./mocks";
import { fetchDownloads, fetchGitHubRepo, fetchUnghStars } from "./requests";
import type { StatsStore } from "./types";

const items = vi.hoisted(() => new Map<string, string>());
const failingKeys = vi.hoisted(() => new Set<string>());

vi.mock("@raycast/api", async () => {
  const { makeLocalStorage } = await import("../utils/mocks");
  return { LocalStorage: makeLocalStorage(items, failingKeys) };
});

vi.mock("../projects/requests", () => ({
  fetchLatestManifest: vi.fn(),
  fetchRepoPackageJson: vi.fn(),
}));

vi.mock("./requests", () => ({
  fetchDownloads: vi.fn(),
  fetchGitHubRepo: vi.fn(),
  fetchUnghStars: vi.fn(),
}));

const requests = {
  downloads: vi.mocked(fetchDownloads),
  github: vi.mocked(fetchGitHubRepo),
  manifest: vi.mocked(fetchLatestManifest),
  packageJson: vi.mocked(fetchRepoPackageJson),
  ungh: vi.mocked(fetchUnghStars),
};

const PROJECTS_KEY = "projects:v1";
const STATS_KEY = "stats:v1";
const NOW = Date.UTC(2026, 11, 13, 12, 0);
const HOUR = 60 * 60 * 1000;
const YEARS = 2026 - 2015 + 1;
const REPO = { owner: "Danilqa", repo: "node-file-router" };
const NPM_INPUT = { kind: "npm", name: "node-file-router" } as const;
const GITHUB_INPUT = { kind: "github", repo: REPO } as const;

function storeProjects(projects: Project[]) {
  items.set(PROJECTS_KEY, JSON.stringify(projects));
}

function storeStats(store: StatsStore) {
  items.set(STATS_KEY, JSON.stringify(store));
}

function storedProjects(): unknown {
  return JSON.parse(items.get(PROJECTS_KEY) ?? "[]");
}

function storedStats(): StatsStore {
  return readSavedStats(items);
}

function requestCount(): number {
  return Object.values(requests).reduce((sum, request) => sum + request.mock.calls.length, 0);
}

function add(input: Parameters<typeof addTrackedProject>[0], signal = new AbortController().signal) {
  return addTrackedProject(input, { signal });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.resetAllMocks();
  items.clear();
  failingKeys.clear();
  requests.manifest.mockResolvedValue({ name: "node-file-router", repository: "github:Danilqa/node-file-router" });
  requests.packageJson.mockResolvedValue({ name: "node-file-router" });
  requests.github.mockResolvedValue({ modified: true, stars: 207, fullName: "Danilqa/node-file-router" });
  requests.downloads.mockResolvedValue(10);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("addTrackedProject", () => {
  it("adds the project and stores the stats it fetched", async () => {
    const added = await add(NPM_INPUT);

    const project = { ...makeNpmProject("node-file-router", REPO), addedAt: NOW };
    expect(added?.project).toEqual(project);
    expect(storedProjects()).toEqual([project]);
    expect(storedStats().projects[project.id]).toEqual(added?.stats);
    expect(added?.stats.stars?.count).toBe(207);
    expect(requests.downloads).toHaveBeenCalledTimes(YEARS);
  });

  it(`sends no request when ${MAX_PROJECTS} projects are stored`, async () => {
    storeProjects(Array.from({ length: MAX_PROJECTS }, (_, i) => makeNpmProject(`p${i}`)));

    await expect(add(NPM_INPUT)).rejects.toBeInstanceOf(ProjectLimitError);
    expect(requestCount()).toBe(0);
  });

  it("sends no request when the typed package is already stored", async () => {
    storeProjects([makeNpmProject("node-file-router")]);

    await expect(add(NPM_INPUT)).rejects.toThrow(new DuplicateProjectError({ name: "node-file-router" }));
    expect(requestCount()).toBe(0);
  });

  it("sends no request when the typed repository is already stored", async () => {
    storeProjects([makeNpmProject("node-file-router", { owner: "danilqa", repo: "Node-File-Router" })]);

    await expect(add(GITHUB_INPUT)).rejects.toBeInstanceOf(DuplicateProjectError);
    expect(requestCount()).toBe(0);
  });

  it("fetches no stats for a duplicate found only by looking the project up", async () => {
    storeProjects([makeNpmProject("node-file-router")]);

    await expect(add(GITHUB_INPUT)).rejects.toBeInstanceOf(DuplicateProjectError);
    expect(requests.packageJson).toHaveBeenCalledTimes(1);
    expect(requests.manifest).toHaveBeenCalledTimes(1);
    expect(requestCount()).toBe(2);
    expect(storedProjects()).toEqual([makeNpmProject("node-file-router")]);
  });

  it("drops a repository that does not exist when the project has a package", async () => {
    requests.github.mockRejectedValueOnce(new NotFoundError("No GitHub repository Danilqa/node-file-router"));

    const added = await add(NPM_INPUT);

    const project = {
      id: "npm:node-file-router",
      name: "node-file-router",
      npmPackage: "node-file-router",
      addedAt: NOW,
    };
    expect(added?.project).toEqual(project);
    expect(added?.stats.starsFailure).toBeUndefined();
    expect(added?.stats.downloads).toBeDefined();
    expect(storedProjects()).toEqual([project]);
    expect(storedStats().projects[project.id]).toEqual({ downloads: added?.stats.downloads });
  });

  it("refuses a repository that does not exist when there is no package", async () => {
    requests.packageJson.mockResolvedValueOnce(undefined);
    requests.github.mockRejectedValueOnce(new NotFoundError("No GitHub repository Danilqa/node-file-router"));

    await expect(add(GITHUB_INPUT)).rejects.toThrow("No GitHub repository Danilqa/node-file-router");
    expect(storedProjects()).toEqual([]);
    expect(items.has(STATS_KEY)).toBe(false);
  });

  it("writes only the blocks this run set, over what another run saved meanwhile", async () => {
    storeStats({ projects: {}, blockedUntil: { npm: NOW + HOUR } });
    requests.packageJson.mockResolvedValueOnce(undefined);
    requests.github.mockRejectedValueOnce(new RateLimitedError("GitHub rate limit reached", NOW + 2 * HOUR));
    requests.ungh.mockImplementationOnce(() => {
      storeStats({ projects: { "npm:other": {} }, blockedUntil: { npm: NOW + 3 * HOUR } });
      return Promise.resolve(207);
    });

    const added = await add(GITHUB_INPUT);

    expect(added?.stats.stars).toEqual({ count: 207, fetchedAt: NOW, source: "ungh" });
    expect(storedStats()).toEqual({
      projects: { "npm:other": {}, "github:danilqa/node-file-router": added?.stats },
      blockedUntil: { npm: NOW + 3 * HOUR, github: NOW + 2 * HOUR },
    });
  });

  it("counts the project as added when only saving its stats fails", async () => {
    failingKeys.add(STATS_KEY);

    const added = await add(NPM_INPUT);

    expect(added?.project.id).toBe("npm:node-file-router");
    expect(storedProjects()).toHaveLength(1);
  });

  it("gives the first load up to a minute instead of the 20 second refresh budget", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(NOW);
    // 12 yearly requests of 4.5 s each: 54 s in all.
    requests.downloads.mockImplementation(
      (_, __, ___, signal) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => resolve(10), 4_500);
          signal?.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(toError(signal.reason));
          });
        }),
    );

    const adding = add(NPM_INPUT);
    await vi.advanceTimersByTimeAsync(YEARS * 4_500);
    const added = await adding;

    expect(requests.downloads).toHaveBeenCalledTimes(YEARS);
    expect(added?.stats.downloadsFailure).toBeUndefined();
    expect(added?.stats.downloads).toBeDefined();
  });

  it("stops the first load after a minute", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(NOW);
    requests.downloads.mockImplementation(
      (_, __, ___, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(toError(signal.reason)));
        }),
    );

    const adding = add(NPM_INPUT);
    await vi.advanceTimersByTimeAsync(60_000 - 1);
    expect(requests.downloads.mock.calls[0]?.[3]?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const added = await adding;

    expect(added?.stats.downloadsFailure).toEqual({ message: "Took too long", at: NOW });
  });

  it("adds nothing once cancelled", async () => {
    const controller = new AbortController();
    requests.manifest.mockImplementationOnce(() => {
      controller.abort();
      return Promise.resolve({ name: "node-file-router" });
    });

    expect(await add(NPM_INPUT, controller.signal)).toBeUndefined();
    expect(storedProjects()).toEqual([]);
    expect(items.has(STATS_KEY)).toBe(false);
  });
});
