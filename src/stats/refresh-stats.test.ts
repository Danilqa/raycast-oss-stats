import { LocalStorage } from "@raycast/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeNpmProject } from "../projects/mocks";
import type { Project } from "../projects/types";
import { NotFoundError, RateLimitedError, RequestError } from "../utils/api";
import { HOUR_MS, MINUTE_MS } from "../utils/date-time";
import { toError } from "../utils/error";
import type * as DownloadsModule from "./downloads";
import { refreshDownloads } from "./downloads";
import { readSavedStats } from "./mocks";
import { REFRESH_INTERVAL_MS, REQUEST_BUDGET_MS } from "./refresh-policy";
import { refreshProjectStats, refreshStats } from "./refresh-stats";
import { refreshStars } from "./stars";
import type { DownloadsSnapshot, ProjectStats, StarsSnapshot, StatsStore } from "./types";

const items = vi.hoisted(() => new Map<string, string>());

vi.mock("@raycast/api", async () => {
  const { makeLocalStorage } = await import("../utils/mocks");
  return { LocalStorage: makeLocalStorage(items) };
});

vi.mock("./stars", () => ({ refreshStars: vi.fn() }));

vi.mock("./downloads", async (importOriginal) => ({
  ...(await importOriginal<typeof DownloadsModule>()),
  refreshDownloads: vi.fn(),
}));

const stars = vi.mocked(refreshStars);
const downloads = vi.mocked(refreshDownloads);
const setItem = vi.mocked(LocalStorage.setItem);
const getItem = vi.mocked(LocalStorage.getItem);

const KEY = "stats:v1";
const NOW = Date.UTC(2026, 11, 13, 12, 0);
const STALE = NOW - REFRESH_INTERVAL_MS;
const FRESH = NOW - HOUR_MS;

function project(name: string): Project {
  return makeNpmProject(name, { owner: "o", repo: name });
}

function starsAt(fetchedAt: number, count = 1): StarsSnapshot {
  return { count, fetchedAt, source: "github" };
}

function downloadsAt(fetchedAt: number, total = 1): DownloadsSnapshot {
  return { years: { "2026": { downloads: total, final: false } }, fetchedAt };
}

function fresh(): ProjectStats {
  return { stars: starsAt(FRESH), downloads: downloadsAt(FRESH) };
}

function stored(store: Partial<StatsStore>) {
  items.set(KEY, JSON.stringify({ projects: {}, blockedUntil: {}, ...store }));
}

function storedProjects(projects: Project[]) {
  items.set("projects:v1", JSON.stringify(projects));
}

function saved(): StatsStore {
  return readSavedStats(items);
}

function context(overrides: Partial<Parameters<typeof refreshProjectStats>[2]> = {}) {
  return { now: NOW, mode: "auto" as const, blockedUntil: {}, deadline: NOW + REQUEST_BUDGET_MS, ...overrides };
}

/** A fetch that never answers on its own and fails as `fetch` does once its signal aborts. */
function hangUntilAborted(signal: AbortSignal | undefined): Promise<never> {
  return new Promise((_, reject) => {
    signal?.addEventListener("abort", () => reject(toError(signal.reason)));
  });
}

function useFakeClock() {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(NOW);
}

const A = project("a");
const B = project("b");
const C = project("c");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  items.clear();
  storedProjects([A, B, C]);
  stars.mockReset();
  downloads.mockReset();
  stars.mockImplementation((_, __, ctx) => Promise.resolve(starsAt(ctx.now, 100)));
  downloads.mockImplementation((_, __, now) => Promise.resolve(downloadsAt(now, 500)));
  setItem.mockClear();
  getItem.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("refreshStats", () => {
  it("makes no call and writes nothing when nothing is due", async () => {
    stored({ projects: { [A.id]: fresh(), [B.id]: fresh() } });

    const result = await refreshStats([A, B], { mode: "auto" });

    expect(result).toEqual({
      store: { projects: { [A.id]: fresh(), [B.id]: fresh() }, blockedUntil: {} },
      attempted: 0,
    });
    expect(stars).not.toHaveBeenCalled();
    expect(downloads).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("fetches only the stale stars", async () => {
    stored({ projects: { [A.id]: { ...fresh(), stars: starsAt(STALE, 7) }, [B.id]: fresh() } });

    const result = await refreshStats([A, B], { mode: "auto", token: "ghp_x" });

    expect(stars).toHaveBeenCalledTimes(1);
    expect(stars).toHaveBeenCalledWith(
      A.github,
      starsAt(STALE, 7),
      expect.objectContaining({ now: NOW, token: "ghp_x" }),
      expect.any(AbortSignal),
    );
    expect(downloads).not.toHaveBeenCalled();
    expect(result.attempted).toBe(1);
    expect(result.store.projects[A.id]).toEqual({ ...fresh(), stars: starsAt(NOW, 100) });
    expect(saved()).toEqual(result.store);
  });

  it("fetches everything for a project with no stats", async () => {
    const result = await refreshStats([A], { mode: "auto" });

    expect(result.attempted).toBe(2);
    expect(downloads).toHaveBeenCalledWith("a", undefined, NOW, undefined, expect.any(AbortSignal));
    expect(saved().projects[A.id]).toEqual({ stars: starsAt(NOW, 100), downloads: downloadsAt(NOW, 500) });
  });

  it("keeps the old snapshot and records the failure when a fetch fails", async () => {
    stored({ projects: { [A.id]: { stars: starsAt(STALE, 7), downloads: downloadsAt(STALE, 9) } } });
    stars.mockRejectedValueOnce(new RequestError("GitHub answered 500"));
    downloads.mockRejectedValueOnce(new NotFoundError('No npm package named "a"'));

    const result = await refreshStats([A], { mode: "auto" });

    expect(result.attempted).toBe(2);
    expect(saved().projects[A.id]).toEqual({
      stars: starsAt(STALE, 7),
      starsFailure: { message: "GitHub answered 500", at: NOW },
      downloads: downloadsAt(STALE, 9),
      downloadsFailure: { message: 'No npm package named "a"', at: NOW, notFound: true },
    });
  });

  it("clears the failure when the next attempt succeeds", async () => {
    stored({
      projects: {
        [A.id]: {
          stars: starsAt(STALE, 7),
          starsFailure: { message: "GitHub answered 500", at: NOW - 2 * HOUR_MS },
          downloads: downloadsAt(STALE, 9),
          downloadsFailure: { message: "npm answered 500", at: NOW - 2 * HOUR_MS },
        },
      },
    });

    await refreshStats([A], { mode: "auto" });

    expect(saved().projects[A.id]).toStrictEqual({ stars: starsAt(NOW, 100), downloads: downloadsAt(NOW, 500) });
  });

  it("waits the full refresh interval before asking again for a package or repository that was not found", async () => {
    const notFound = (at: number) => ({ message: "not found", at, notFound: true as const });
    stored({
      projects: {
        [A.id]: { starsFailure: notFound(NOW - 2 * HOUR_MS), downloadsFailure: notFound(NOW - 2 * HOUR_MS) },
        [B.id]: { starsFailure: notFound(STALE), downloadsFailure: notFound(STALE) },
      },
    });

    await refreshStats([A, B], { mode: "auto" });

    expect(stars.mock.calls.map(([repo]) => repo)).toEqual([B.github]);
    expect(downloads.mock.calls.map(([pkg]) => pkg)).toEqual(["b"]);
  });

  it("asks again for a package that was not found on a manual refresh 10 minutes later", async () => {
    stored({
      projects: {
        [A.id]: { ...fresh(), downloadsFailure: { message: "x", at: NOW - 10 * MINUTE_MS, notFound: true } },
      },
    });

    await refreshStats([A], { mode: "manual" });

    expect(downloads).toHaveBeenCalledTimes(1);
  });

  it("stops npm calls after an npm rate limit while stars continue", async () => {
    const retryAt = NOW + 2 * HOUR_MS;
    downloads.mockRejectedValueOnce(new RateLimitedError("npm rate limit reached", retryAt));

    const result = await refreshStats([A, B, C], { mode: "auto" });

    expect(downloads).toHaveBeenCalledTimes(1);
    expect(stars).toHaveBeenCalledTimes(3);
    expect(result.attempted).toBe(4);
    expect(saved().blockedUntil).toEqual({ npm: retryAt });
    expect(saved().projects[A.id]?.downloadsFailure).toEqual({ message: "npm rate limit reached", at: NOW });
    expect(saved().projects[B.id]).toEqual({ stars: starsAt(NOW, 100) });
  });

  it("skips a blocked npm host even in manual mode", async () => {
    stored({
      projects: { [A.id]: { stars: starsAt(STALE), downloads: downloadsAt(STALE) } },
      blockedUntil: { npm: NOW + 1 },
    });

    const result = await refreshStats([A], { mode: "manual" });

    expect(downloads).not.toHaveBeenCalled();
    expect(stars).toHaveBeenCalledTimes(1);
    expect(result.attempted).toBe(1);
    expect(saved().blockedUntil).toEqual({ npm: NOW + 1 });
  });

  it("drops an expired block and asks the host again", async () => {
    stored({ projects: { [A.id]: fresh() }, blockedUntil: { npm: NOW, github: NOW - 1 } });

    const result = await refreshStats([A], { mode: "manual" });

    expect(downloads).toHaveBeenCalledTimes(1);
    expect(result.store.blockedUntil).toEqual({});
    expect(saved().blockedUntil).toEqual({});
  });

  it("skips stars while api.github.com is blocked and a token is set", async () => {
    stored({
      projects: { [A.id]: { stars: starsAt(STALE), downloads: downloadsAt(FRESH) } },
      blockedUntil: { github: NOW + HOUR_MS },
    });

    const result = await refreshStats([A], { mode: "auto", token: "ghp_x" });

    expect(stars).not.toHaveBeenCalled();
    expect(result.attempted).toBe(0);
    expect(setItem).not.toHaveBeenCalled();
  });

  it("still asks for stars while api.github.com is blocked and no token is set", async () => {
    stored({
      projects: { [A.id]: { stars: starsAt(STALE), downloads: downloadsAt(FRESH) } },
      blockedUntil: { github: NOW + HOUR_MS },
    });

    await refreshStats([A], { mode: "auto" });

    expect(stars).toHaveBeenCalledTimes(1);
  });

  it("stores a GitHub block set while fetching stars", async () => {
    stars.mockImplementation((_, __, ctx) => {
      ctx.blockedUntil.github = NOW + HOUR_MS;
      return Promise.resolve({ count: 3, fetchedAt: ctx.now, source: "ungh" });
    });

    await refreshStats([A], { mode: "auto" });

    expect(saved().blockedUntil).toEqual({ github: NOW + HOUR_MS });
  });

  it("stops stars calls after a rate limit from ungh.cc", async () => {
    stars.mockRejectedValueOnce(new RateLimitedError("ungh.cc rate limit reached", NOW + HOUR_MS));

    const result = await refreshStats([A, B], { mode: "auto" });

    expect(stars).toHaveBeenCalledTimes(1);
    expect(downloads).toHaveBeenCalledTimes(2);
    expect(result.attempted).toBe(3);
  });

  it("starts no call after the deadline", async () => {
    stars.mockImplementation((_, __, ctx) => {
      vi.setSystemTime(NOW + REQUEST_BUDGET_MS);
      return Promise.resolve(starsAt(ctx.now, 100));
    });
    stored({ projects: { [A.id]: { downloads: downloadsAt(FRESH) }, [B.id]: { downloads: downloadsAt(FRESH) } } });

    const result = await refreshStats([A, B], { mode: "auto" });

    expect(stars).toHaveBeenCalledTimes(1);
    expect(result.attempted).toBe(1);
    expect(saved().projects[B.id]).toEqual({ downloads: downloadsAt(FRESH) });
  });

  it("prunes an entry whose project is in neither the list given nor storage", async () => {
    stored({ projects: { [A.id]: { stars: starsAt(STALE), downloads: downloadsAt(FRESH) }, "npm:gone": fresh() } });

    const result = await refreshStats([A], { mode: "auto" });

    expect(Object.keys(saved().projects)).toEqual([A.id]);
    expect(result.store).toEqual(saved());
  });

  it("keeps entries and blocks written by someone else during the run", async () => {
    stored({ projects: { [A.id]: { stars: starsAt(STALE), downloads: downloadsAt(FRESH) }, [B.id]: fresh() } });
    stars.mockImplementation((_, __, ctx) => {
      stored({
        projects: {
          [A.id]: { stars: starsAt(STALE), downloads: downloadsAt(NOW, 42) },
          [B.id]: { stars: starsAt(NOW, 77) },
        },
        blockedUntil: { npm: NOW + HOUR_MS },
      });
      return Promise.resolve(starsAt(ctx.now, 100));
    });

    const result = await refreshStats([A, B], { mode: "auto" });

    expect(saved()).toEqual({
      projects: {
        [A.id]: { stars: starsAt(NOW, 100), downloads: downloadsAt(NOW, 42) },
        [B.id]: { stars: starsAt(NOW, 77) },
      },
      blockedUntil: { npm: NOW + HOUR_MS },
    });
    expect(result.store).toEqual(saved());
  });

  it("visits projects in list order and never overlaps calls to the same host", async () => {
    const calls: string[] = [];
    const inFlight = { stars: 0, downloads: 0 };
    let maxInFlight = { stars: 0, downloads: 0 };
    let bothHostsAtOnce = false;
    async function track(host: "stars" | "downloads", name: string) {
      calls.push(`${host}:${name}`);
      inFlight[host]++;
      maxInFlight = {
        stars: Math.max(maxInFlight.stars, inFlight.stars),
        downloads: Math.max(maxInFlight.downloads, inFlight.downloads),
      };
      bothHostsAtOnce ||= inFlight.stars > 0 && inFlight.downloads > 0;
      for (let tick = 0; tick < 5; tick++) {
        await Promise.resolve();
      }
      inFlight[host]--;
    }
    stars.mockImplementation(async (repo, _, ctx) => {
      await track("stars", repo.repo);
      return starsAt(ctx.now);
    });
    downloads.mockImplementation(async (pkg, _, now) => {
      await track("downloads", pkg);
      return downloadsAt(now);
    });

    await refreshStats([C, A, B], { mode: "auto" });

    expect(calls.filter((call) => call.startsWith("stars:"))).toEqual(["stars:c", "stars:a", "stars:b"]);
    expect(calls.filter((call) => call.startsWith("downloads:"))).toEqual([
      "downloads:c",
      "downloads:a",
      "downloads:b",
    ]);
    expect(maxInFlight).toEqual({ stars: 1, downloads: 1 });
    expect(bothHostsAtOnce).toBe(true);
  });

  it("passes on a signal that follows the caller's and starts no call once it is aborted", async () => {
    const controller = new AbortController();
    stars.mockImplementation(() => {
      controller.abort();
      return Promise.reject(toError(controller.signal.reason));
    });
    stored({ projects: { [A.id]: { downloads: downloadsAt(FRESH) }, [B.id]: { downloads: downloadsAt(FRESH) } } });

    const result = await refreshStats([A, B], { mode: "auto", signal: controller.signal });

    expect(stars).toHaveBeenCalledTimes(1);
    expect(stars.mock.calls[0]?.[3]?.aborted).toBe(true);
    expect(result.attempted).toBe(1);
    expect(saved().projects[A.id]).toStrictEqual({ downloads: downloadsAt(FRESH) });
  });

  it("leaves a metric cancelled mid-fetch untouched and saves the metric that finished", async () => {
    const controller = new AbortController();
    const previousStars = {
      stars: starsAt(STALE, 7),
      starsFailure: { message: "GitHub answered 500", at: NOW - 2 * HOUR_MS },
    };
    stored({ projects: { [A.id]: { ...previousStars, downloads: downloadsAt(STALE, 9) } } });
    let hasDownloadsFinished = false;
    downloads.mockImplementation((_, __, now) => {
      hasDownloadsFinished = true;
      return Promise.resolve(downloadsAt(now, 500));
    });
    stars.mockImplementation(async () => {
      while (!hasDownloadsFinished) {
        await Promise.resolve();
      }
      controller.abort();
      throw controller.signal.reason;
    });

    const result = await refreshStats([A], { mode: "auto", signal: controller.signal });

    expect(result.attempted).toBe(2);
    expect(saved().projects[A.id]).toStrictEqual({ ...previousStars, downloads: downloadsAt(NOW, 500) });
  });

  it("records a timeout as a failure while the signal is not aborted", async () => {
    const controller = new AbortController();
    stored({ projects: { [A.id]: { stars: starsAt(STALE, 7), downloads: downloadsAt(FRESH) } } });
    stars.mockRejectedValueOnce(new DOMException("The operation was aborted due to timeout", "TimeoutError"));

    await refreshStats([A], { mode: "auto", signal: controller.signal });

    expect(saved().projects[A.id]).toEqual({
      stars: starsAt(STALE, 7),
      starsFailure: { message: "Could not refresh stars", at: NOW },
      downloads: downloadsAt(FRESH),
    });
  });

  it("stops a fetch that outlives the budget, records it as a failure and keeps what finished", async () => {
    useFakeClock();
    stored({ projects: { [B.id]: { downloads: downloadsAt(STALE, 9) } } });
    downloads.mockImplementation(async (pkg, _, now, __, signal) =>
      pkg === "b" ? hangUntilAborted(signal) : downloadsAt(now, 500),
    );
    let settled = false;

    const run = refreshStats([A, B], { mode: "auto" }).finally(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(REQUEST_BUDGET_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const result = await run;

    expect(Date.now()).toBe(NOW + REQUEST_BUDGET_MS);
    expect(result.attempted).toBe(4);
    expect(saved().projects[A.id]).toEqual({ stars: starsAt(NOW, 100), downloads: downloadsAt(NOW, 500) });
    expect(saved().projects[B.id]).toEqual({
      stars: starsAt(NOW, 100),
      downloads: downloadsAt(STALE, 9),
      downloadsFailure: { message: "Took too long", at: NOW },
    });
  });

  it("records nothing for a fetch the caller cancels before the budget runs out", async () => {
    useFakeClock();
    const controller = new AbortController();
    stored({ projects: { [A.id]: { stars: starsAt(FRESH), downloads: downloadsAt(STALE, 9) } } });
    downloads.mockImplementation(async (_, __, ___, ____, signal) => hangUntilAborted(signal));

    const run = refreshStats([A], { mode: "auto", signal: controller.signal });
    await vi.advanceTimersByTimeAsync(REQUEST_BUDGET_MS / 2);
    controller.abort();
    const result = await run;

    expect(result.attempted).toBe(1);
    expect(saved().projects[A.id]).toStrictEqual({ stars: starsAt(FRESH), downloads: downloadsAt(STALE, 9) });
  });

  it("keeps the stats of a project added to storage during the run", async () => {
    const D = project("d");
    storedProjects([A]);
    stored({ projects: { [A.id]: { stars: starsAt(STALE), downloads: downloadsAt(FRESH) } } });
    stars.mockImplementation((_, __, ctx) => {
      storedProjects([A, D]);
      stored({ projects: { [A.id]: { stars: starsAt(STALE), downloads: downloadsAt(FRESH) }, [D.id]: fresh() } });
      return Promise.resolve(starsAt(ctx.now, 100));
    });

    await refreshStats([A], { mode: "auto" });

    expect(saved().projects).toEqual({
      [A.id]: { stars: starsAt(NOW, 100), downloads: downloadsAt(FRESH) },
      [D.id]: fresh(),
    });
  });

  it("prunes a project removed from storage during the run even though it was in the list given", async () => {
    storedProjects([A, B]);
    stored({ projects: { [A.id]: { stars: starsAt(STALE) }, [B.id]: { stars: starsAt(STALE) } } });
    stars.mockImplementation((repo, __, ctx) => {
      storedProjects([A]);
      return Promise.resolve(starsAt(ctx.now, repo.repo === "a" ? 1 : 2));
    });

    const result = await refreshStats([A, B], { mode: "auto" });

    expect(stars).toHaveBeenCalledTimes(2);
    expect(saved().projects).toEqual({ [A.id]: { stars: starsAt(NOW, 1), downloads: downloadsAt(NOW, 500) } });
    expect(result.store).toEqual(saved());
  });
});

describe("refreshProjectStats", () => {
  it("refreshes both metrics without touching storage", async () => {
    const stats = await refreshProjectStats(A, undefined, context());

    expect(stats).toEqual({ stars: starsAt(NOW, 100), downloads: downloadsAt(NOW, 500) });
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("refreshes only the metrics the project has", async () => {
    const githubOnly: Project = { id: "github:o/r", name: "r", github: { owner: "o", repo: "r" }, addedAt: 1 };

    expect(await refreshProjectStats(githubOnly, undefined, context())).toEqual({ stars: starsAt(NOW, 100) });
    expect(downloads).not.toHaveBeenCalled();
  });

  it("keeps the error message of a request error", async () => {
    stars.mockRejectedValueOnce(new RateLimitedError("GitHub rate limit reached", NOW + HOUR_MS));

    const stats = await refreshProjectStats(A, { stars: starsAt(STALE, 7) }, context({ token: "ghp_x" }));

    expect(stats.stars).toEqual(starsAt(STALE, 7));
    expect(stats.starsFailure).toEqual({ message: "GitHub rate limit reached", at: NOW });
  });

  it("marks a failure whose project or repository does not exist", async () => {
    stars.mockRejectedValueOnce(new NotFoundError("No GitHub repository o/a"));

    const stats = await refreshProjectStats(A, undefined, context());

    expect(stats.starsFailure).toEqual({ message: "No GitHub repository o/a", at: NOW, notFound: true });
  });

  it("does not mark a transient failure as not found", async () => {
    stars.mockRejectedValueOnce(new RequestError("GitHub did not respond"));

    const stats = await refreshProjectStats(A, undefined, context());

    expect(stats.starsFailure).toEqual({ message: "GitHub did not respond", at: NOW });
  });

  it("uses a plain sentence for any other error", async () => {
    downloads.mockRejectedValueOnce(new TypeError("x is undefined"));

    const stats = await refreshProjectStats(A, undefined, context());

    expect(stats.downloadsFailure).toEqual({ message: "Could not refresh downloads", at: NOW });
  });

  it("sets the npm block on an npm rate limit", async () => {
    downloads.mockRejectedValueOnce(new RateLimitedError("npm rate limit reached", NOW + HOUR_MS));
    const ctx = context();

    await refreshProjectStats(A, undefined, ctx);

    expect(ctx.blockedUntil).toEqual({ npm: NOW + HOUR_MS });
  });

  it("leaves a metric that is not due untouched", async () => {
    const previous: ProjectStats = {
      stars: starsAt(FRESH, 7),
      starsFailure: { message: "old", at: FRESH - 1 },
      downloads: downloadsAt(STALE),
    };

    const stats = await refreshProjectStats(A, previous, context());

    expect(stars).not.toHaveBeenCalled();
    expect(stats).toEqual({
      stars: starsAt(FRESH, 7),
      starsFailure: { message: "old", at: FRESH - 1 },
      downloads: downloadsAt(NOW, 500),
    });
  });

  it("stops a fetch still running at the deadline and records it as a failure", async () => {
    useFakeClock();
    stars.mockImplementation(async (_, __, ___, signal) => hangUntilAborted(signal));

    const run = refreshProjectStats(A, undefined, context());
    await vi.advanceTimersByTimeAsync(REQUEST_BUDGET_MS);

    expect(await run).toEqual({
      starsFailure: { message: "Took too long", at: NOW },
      downloads: downloadsAt(NOW, 500),
    });
  });

  it("starts nothing past the deadline", async () => {
    expect(await refreshProjectStats(A, undefined, context({ deadline: NOW }))).toEqual({});
    expect(stars).not.toHaveBeenCalled();
    expect(downloads).not.toHaveBeenCalled();
  });
});
