import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchGitHubRepo, fetchUnghStars, NotFoundError, RateLimitedError } from "./requests";
import type * as RequestsModule from "./requests";
import { refreshStars } from "./stars";
import type { BlockedUntil, StarsSnapshot } from "./types";

vi.mock("./requests", async (importOriginal) => ({
  ...(await importOriginal<typeof RequestsModule>()),
  fetchGitHubRepo: vi.fn(),
  fetchUnghStars: vi.fn(),
}));

const github = vi.mocked(fetchGitHubRepo);
const ungh = vi.mocked(fetchUnghStars);

const REPO = { owner: "Danilqa", repo: "node-file-router" };
const NOW = Date.UTC(2026, 11, 13, 12, 0);
const RESET = NOW + 30 * 60 * 1000;

function context(overrides: { token?: string; blockedUntil?: BlockedUntil } = {}) {
  return { now: NOW, blockedUntil: {}, ...overrides };
}

beforeEach(() => {
  github.mockReset();
  ungh.mockReset();
});

describe("refreshStars", () => {
  it("reads the count from api.github.com", async () => {
    github.mockResolvedValueOnce({ modified: true, stars: 207, fullName: "Danilqa/node-file-router", etag: '"e1"' });

    await expect(refreshStars(REPO, undefined, context({ token: "ghp_x" }))).resolves.toEqual({
      count: 207,
      fetchedAt: NOW,
      source: "github",
      etag: '"e1"',
    });
    expect(github).toHaveBeenCalledWith(REPO, { token: "ghp_x", etag: undefined }, undefined);
    expect(ungh).not.toHaveBeenCalled();
  });

  it("passes the signal on", async () => {
    github.mockResolvedValueOnce({ modified: true, stars: 207, fullName: "Danilqa/node-file-router" });
    const signal = new AbortController().signal;

    await refreshStars(REPO, undefined, context(), signal);

    expect(github).toHaveBeenCalledWith(REPO, { token: undefined, etag: undefined }, signal);
  });

  it("sends the previous etag and keeps the count when nothing changed", async () => {
    const previous: StarsSnapshot = { count: 205, fetchedAt: NOW - 1, source: "github", etag: '"e1"' };
    github.mockResolvedValueOnce({ modified: false });

    await expect(refreshStars(REPO, previous, context())).resolves.toEqual({
      count: 205,
      fetchedAt: NOW,
      source: "github",
      etag: '"e1"',
    });
    expect(github).toHaveBeenCalledWith(REPO, { token: undefined, etag: '"e1"' }, undefined);
  });

  it("replaces the etag when the repository changed", async () => {
    const previous: StarsSnapshot = { count: 205, fetchedAt: NOW - 1, source: "github", etag: '"e1"' };
    github.mockResolvedValueOnce({ modified: true, stars: 207, fullName: "Danilqa/node-file-router", etag: '"e2"' });

    await expect(refreshStars(REPO, previous, context())).resolves.toEqual({
      count: 207,
      fetchedAt: NOW,
      source: "github",
      etag: '"e2"',
    });
  });

  it("sends no etag when the previous count came from ungh", async () => {
    const previous: StarsSnapshot = { count: 205, fetchedAt: NOW - 1, source: "ungh", etag: '"stale"' };
    github.mockResolvedValueOnce({ modified: true, stars: 207, fullName: "Danilqa/node-file-router" });

    await refreshStars(REPO, previous, context());

    expect(github).toHaveBeenCalledWith(REPO, { token: undefined, etag: undefined }, undefined);
  });

  it("falls back to ungh and blocks GitHub when rate limited without a token", async () => {
    github.mockRejectedValueOnce(new RateLimitedError("GitHub rate limit reached", RESET));
    ungh.mockResolvedValueOnce(207);
    const ctx = context();

    await expect(refreshStars(REPO, undefined, ctx)).resolves.toEqual({ count: 207, fetchedAt: NOW, source: "ungh" });
    expect(ctx.blockedUntil).toEqual({ github: RESET });
    expect(ungh).toHaveBeenCalledWith(REPO, undefined);
  });

  it("throws and blocks GitHub when rate limited with a token", async () => {
    const limited = new RateLimitedError("GitHub rate limit reached", RESET);
    github.mockRejectedValueOnce(limited);
    const ctx = context({ token: "ghp_x" });

    await expect(refreshStars(REPO, undefined, ctx)).rejects.toBe(limited);
    expect(ctx.blockedUntil).toEqual({ github: RESET });
    expect(ungh).not.toHaveBeenCalled();
  });

  it("uses ungh without calling GitHub while GitHub is blocked and there is no token", async () => {
    const previous: StarsSnapshot = { count: 205, fetchedAt: NOW - 1, source: "github", etag: '"e1"' };
    ungh.mockResolvedValueOnce(207);
    const ctx = context({ blockedUntil: { github: RESET } });

    await expect(refreshStars(REPO, previous, ctx)).resolves.toEqual({ count: 207, fetchedAt: NOW, source: "ungh" });
    expect(github).not.toHaveBeenCalled();
    expect(ctx.blockedUntil).toEqual({ github: RESET });
  });

  it("throws a rate limit without calling anyone while GitHub is blocked and there is a token", async () => {
    const ctx = context({ token: "ghp_x", blockedUntil: { github: RESET } });

    const error = await refreshStars(REPO, undefined, ctx).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as RateLimitedError).retryAt).toBe(RESET);
    expect(github).not.toHaveBeenCalled();
    expect(ungh).not.toHaveBeenCalled();
  });

  it("calls GitHub again once the block has expired", async () => {
    github.mockResolvedValueOnce({ modified: true, stars: 207, fullName: "Danilqa/node-file-router" });

    const snapshot = await refreshStars(REPO, undefined, context({ blockedUntil: { github: NOW } }));

    expect(snapshot.source).toBe("github");
    expect(ungh).not.toHaveBeenCalled();
  });

  it("lets a missing repository propagate", async () => {
    github.mockRejectedValueOnce(new NotFoundError("No GitHub repository Danilqa/nope"));

    await expect(refreshStars(REPO, undefined, context())).rejects.toThrow(NotFoundError);
    expect(ungh).not.toHaveBeenCalled();
  });

  it("lets a missing repository on ungh propagate", async () => {
    github.mockRejectedValueOnce(new RateLimitedError("GitHub rate limit reached", RESET));
    ungh.mockRejectedValueOnce(new NotFoundError("No GitHub repository Danilqa/nope"));

    await expect(refreshStars(REPO, undefined, context())).rejects.toThrow(NotFoundError);
  });
});
