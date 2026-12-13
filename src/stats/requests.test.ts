import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError, RateLimitedError, RequestError } from "../utils/api";
import { HOUR_MS, MINUTE_MS } from "../utils/date-time";
import { makeFetchMock } from "../utils/mocks";
import { fetchDownloads, fetchGitHubRepo, fetchUnghStars } from "./requests";

const NOW = Date.UTC(2026, 11, 13, 12, 0, 0);
const REPO = { owner: "Danilqa", repo: "node-file-router" };

const { fetchMock, respond, requestedUrl, requestedInit } = makeFetchMock();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("fetchDownloads", () => {
  it("requests one point range and returns its downloads", async () => {
    respond(200, { downloads: 549, start: "2023-01-01", end: "2023-12-31", package: "node-file-router" });

    await expect(fetchDownloads("node-file-router", "2023-01-01", "2023-12-31")).resolves.toBe(549);
    expect(requestedUrl()).toBe("https://api.npmjs.org/downloads/point/2023-01-01:2023-12-31/node-file-router");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("puts a scoped package in the path as it is", async () => {
    respond(200, { downloads: 10, start: "2026-01-01", end: "2026-12-13", package: "@raycast/api" });

    await fetchDownloads("@raycast/api", "2026-01-01", "2026-12-31");
    expect(requestedUrl()).toBe("https://api.npmjs.org/downloads/point/2026-01-01:2026-12-31/@raycast/api");
  });

  it("rejects a range npm silently clamped", async () => {
    respond(200, { downloads: 900, start: "2024-06-14", end: "2025-12-31", package: "node-file-router" });

    await expect(fetchDownloads("node-file-router", "2023-01-01", "2025-12-31")).rejects.toThrow(
      new RequestError("npm returned incomplete data"),
    );
  });

  it("maps an unknown package to NotFoundError", async () => {
    respond(404, { error: "package nope not found" });

    await expect(fetchDownloads("nope", "2023-01-01", "2023-12-31")).rejects.toThrow(NotFoundError);
  });

  it("maps 429 with Retry-After to RateLimitedError at that time", async () => {
    respond(429, "", { "Retry-After": "120" });

    const error = await fetchDownloads("node-file-router", "2023-01-01", "2023-12-31").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect(error).toHaveProperty("retryAt", NOW + 120_000);
  });

  it("maps 429 without a time to RateLimitedError one hour from now", async () => {
    respond(429, "");

    const error = await fetchDownloads("node-file-router", "2023-01-01", "2023-12-31").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect(error).toHaveProperty("retryAt", NOW + HOUR_MS);
  });

  it("maps a server error to RequestError naming the status", async () => {
    respond(503, "busy");

    await expect(fetchDownloads("node-file-router", "2023-01-01", "2023-12-31")).rejects.toThrow(
      new RequestError("npm returned an error (503)"),
    );
  });

  it("maps a network failure to RequestError", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    await expect(fetchDownloads("node-file-router", "2023-01-01", "2023-12-31")).rejects.toThrow(
      new RequestError("npm didn't respond"),
    );
  });

  it("maps a timeout to RequestError", async () => {
    fetchMock.mockRejectedValueOnce(new DOMException("The operation was aborted due to timeout", "TimeoutError"));

    await expect(fetchDownloads("node-file-router", "2023-01-01", "2023-12-31")).rejects.toThrow(
      new RequestError("npm didn't respond"),
    );
  });

  it("maps an unreadable body to RequestError", async () => {
    respond(200, "<html>");

    await expect(fetchDownloads("node-file-router", "2023-01-01", "2023-12-31")).rejects.toThrow(
      new RequestError("Unexpected response from npm"),
    );
  });
});

describe("fetchGitHubRepo", () => {
  const repoBody = { full_name: "Danilqa/node-file-router", stargazers_count: 207 };

  it("requests the repository anonymously and returns stars and etag", async () => {
    respond(200, repoBody, { ETag: 'W/"abc"' });

    await expect(fetchGitHubRepo(REPO, {})).resolves.toEqual({
      modified: true,
      stars: 207,
      etag: 'W/"abc"',
    });
    expect(requestedUrl()).toBe("https://api.github.com/repos/Danilqa/node-file-router");
    expect(requestedInit().headers).toEqual({
      Accept: "application/vnd.github+json",
      "User-Agent": "raycast-oss-stats",
    });
  });

  it("sends the token and the etag when given", async () => {
    respond(200, repoBody);

    await expect(fetchGitHubRepo(REPO, { token: "ghp_x", etag: 'W/"abc"' })).resolves.toEqual({
      modified: true,
      stars: 207,
    });
    expect(requestedInit().headers).toEqual({
      Accept: "application/vnd.github+json",
      "User-Agent": "raycast-oss-stats",
      Authorization: "Bearer ghp_x",
      "If-None-Match": 'W/"abc"',
    });
  });

  it("reports an unchanged repository on 304", async () => {
    respond(304);

    await expect(fetchGitHubRepo(REPO, { etag: 'W/"abc"' })).resolves.toEqual({ modified: false });
  });

  it("maps an unknown repository to NotFoundError", async () => {
    respond(404, { message: "Not Found" });

    await expect(fetchGitHubRepo(REPO, {})).rejects.toThrow(NotFoundError);
  });

  it("maps 403 with no remaining requests to RateLimitedError at the reset time", async () => {
    const reset = Math.floor(NOW / 1000) + 1800;
    respond(
      403,
      { message: "API rate limit exceeded" },
      { "x-ratelimit-remaining": "0", "x-ratelimit-reset": `${reset}` },
    );

    const error = await fetchGitHubRepo(REPO, {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect(error).toHaveProperty("retryAt", reset * 1000);
  });

  it("maps 403 with no remaining requests and no reset time to one hour from now", async () => {
    respond(403, { message: "API rate limit exceeded" }, { "x-ratelimit-remaining": "0" });

    const error = await fetchGitHubRepo(REPO, {}).catch((e: unknown) => e);
    expect(error).toHaveProperty("retryAt", NOW + HOUR_MS);
  });

  it("maps 429 with Retry-After to RateLimitedError", async () => {
    respond(429, { message: "secondary rate limit" }, { "Retry-After": "60", "x-ratelimit-remaining": "12" });

    const error = await fetchGitHubRepo(REPO, {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect(error).toHaveProperty("retryAt", NOW + 60_000);
  });

  it("maps a bare 429 to RateLimitedError one hour from now", async () => {
    respond(429, { message: "Too Many Requests" });

    const error = await fetchGitHubRepo(REPO, {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect(error).toHaveProperty("retryAt", NOW + HOUR_MS);
  });

  it("maps 429 with Retry-After as an HTTP date to RateLimitedError at that date", async () => {
    const retryAt = NOW + 30 * MINUTE_MS;
    respond(429, { message: "secondary rate limit" }, { "Retry-After": new Date(retryAt).toUTCString() });

    const error = await fetchGitHubRepo(REPO, {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect(error).toHaveProperty("retryAt", retryAt);
  });

  it("maps 429 with no remaining requests to RateLimitedError at the reset time", async () => {
    const reset = Math.floor(NOW / 1000) + 900;
    respond(429, { message: "rate limit" }, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": `${reset}` });

    const error = await fetchGitHubRepo(REPO, {}).catch((e: unknown) => e);
    expect(error).toHaveProperty("retryAt", reset * 1000);
  });

  it("maps 403 that is not a rate limit to RequestError", async () => {
    respond(403, { message: "Forbidden" }, { "x-ratelimit-remaining": "42" });

    await expect(fetchGitHubRepo(REPO, {})).rejects.toThrow(new RequestError("GitHub returned an error (403)"));
  });

  it("maps a server error to RequestError", async () => {
    respond(500, "oops");

    await expect(fetchGitHubRepo(REPO, {})).rejects.toThrow(new RequestError("GitHub returned an error (500)"));
  });

  it("maps a network failure to RequestError", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    await expect(fetchGitHubRepo(REPO, {})).rejects.toThrow(new RequestError("GitHub didn't respond"));
  });
});

describe("fetchUnghStars", () => {
  it("returns the star count from ungh.cc", async () => {
    respond(200, { repo: { repo: "Danilqa/node-file-router", stars: 207 } });

    await expect(fetchUnghStars(REPO)).resolves.toBe(207);
    expect(requestedUrl()).toBe("https://ungh.cc/repos/Danilqa/node-file-router");
  });

  it("maps an unknown repository to NotFoundError", async () => {
    respond(404, { error: "not found" });

    await expect(fetchUnghStars(REPO)).rejects.toThrow(NotFoundError);
  });

  it("maps a server error to RequestError", async () => {
    respond(502, "bad gateway");

    await expect(fetchUnghStars(REPO)).rejects.toThrow(new RequestError("ungh.cc returned an error (502)"));
  });

  it("maps 429 to RateLimitedError", async () => {
    respond(429, "Too Many Requests");

    const error = await fetchUnghStars(REPO).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect(error).toHaveProperty("retryAt", NOW + HOUR_MS);
  });
});

describe("the caller's signal", () => {
  it("reaches the request of fetchDownloads", async () => {
    const controller = new AbortController();
    respond(200, { downloads: 1, start: "2023-01-01", end: "2023-12-31", package: "x" });

    await fetchDownloads("x", "2023-01-01", "2023-12-31", controller.signal);
    controller.abort();
    expect(requestedInit().signal?.aborted).toBe(true);
  });

  it("reaches the request of fetchGitHubRepo", async () => {
    const controller = new AbortController();
    respond(200, { stargazers_count: 207 });

    await fetchGitHubRepo(REPO, {}, controller.signal);
    controller.abort();
    expect(requestedInit().signal?.aborted).toBe(true);
  });

  it("reaches the request of fetchUnghStars", async () => {
    const controller = new AbortController();
    respond(200, { repo: { stars: 207 } });

    await fetchUnghStars(REPO, controller.signal);
    controller.abort();
    expect(requestedInit().signal?.aborted).toBe(true);
  });
});
