import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchDownloads,
  fetchGitHubRepo,
  fetchLatestManifest,
  fetchRepoPackageJson,
  fetchUnghStars,
  NotFoundError,
  RateLimitedError,
  RequestError,
} from "./requests";

const NOW = Date.UTC(2026, 11, 13, 12, 0, 0);
const HOUR = 60 * 60 * 1000;
const REPO = { owner: "Danilqa", repo: "node-file-router" };

const fetchMock = vi.fn<typeof fetch>();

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

function respond(status: number, body?: unknown, headers?: Record<string, string>) {
  const text = body === undefined ? null : typeof body === "string" ? body : JSON.stringify(body);
  fetchMock.mockResolvedValueOnce(new Response(text, { status, headers }));
}

function requestedUrl(): string {
  return String(fetchMock.mock.calls[0][0]);
}

function requestedInit(): RequestInit {
  return fetchMock.mock.calls[0][1] ?? {};
}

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

    await expect(fetchDownloads("node-file-router", "2023-01-01", "2025-12-31")).rejects.toThrow(RequestError);
  });

  it("maps an unknown package to NotFoundError", async () => {
    respond(404, { error: "package nope not found" });

    await expect(fetchDownloads("nope", "2023-01-01", "2023-12-31")).rejects.toThrow(NotFoundError);
  });

  it("maps 429 with Retry-After to RateLimitedError at that time", async () => {
    respond(429, "", { "Retry-After": "120" });

    const error = await fetchDownloads("node-file-router", "2023-01-01", "2023-12-31").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as RateLimitedError).retryAt).toBe(NOW + 120_000);
  });

  it("maps 429 without a time to RateLimitedError one hour from now", async () => {
    respond(429, "");

    const error = await fetchDownloads("node-file-router", "2023-01-01", "2023-12-31").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as RateLimitedError).retryAt).toBe(NOW + HOUR);
  });

  it("maps a server error to RequestError naming the status", async () => {
    respond(503, "busy");

    await expect(fetchDownloads("node-file-router", "2023-01-01", "2023-12-31")).rejects.toThrow(
      new RequestError("npm answered 503"),
    );
  });

  it("maps a network failure to RequestError", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    await expect(fetchDownloads("node-file-router", "2023-01-01", "2023-12-31")).rejects.toThrow(
      new RequestError("npm did not respond"),
    );
  });

  it("maps a timeout to RequestError", async () => {
    fetchMock.mockRejectedValueOnce(new DOMException("The operation was aborted due to timeout", "TimeoutError"));

    await expect(fetchDownloads("node-file-router", "2023-01-01", "2023-12-31")).rejects.toThrow(
      new RequestError("npm did not respond"),
    );
  });

  it("maps an unreadable body to RequestError", async () => {
    respond(200, "<html>");

    await expect(fetchDownloads("node-file-router", "2023-01-01", "2023-12-31")).rejects.toThrow(RequestError);
  });
});

describe("timeout and cancellation", () => {
  it("gives every request an 8 second timeout", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    respond(200, { downloads: 1, start: "2023-01-01", end: "2023-12-31", package: "x" });

    await fetchDownloads("x", "2023-01-01", "2023-12-31");
    expect(timeout).toHaveBeenCalledWith(8000);
    expect(requestedInit().signal).toBeInstanceOf(AbortSignal);
  });

  it("aborts the request when the caller's signal aborts", async () => {
    const controller = new AbortController();
    respond(200, { downloads: 1, start: "2023-01-01", end: "2023-12-31", package: "x" });

    await fetchDownloads("x", "2023-01-01", "2023-12-31", controller.signal);
    controller.abort();
    expect(requestedInit().signal?.aborted).toBe(true);
  });

  it("rethrows the caller's abort instead of reporting a failed request", async () => {
    const controller = new AbortController();
    controller.abort(new Error("cancelled"));
    fetchMock.mockRejectedValueOnce(new DOMException("aborted", "AbortError"));

    await expect(fetchDownloads("x", "2023-01-01", "2023-12-31", controller.signal)).rejects.toThrow("cancelled");
  });
});

describe("fetchLatestManifest", () => {
  it("returns the latest version's name and repository", async () => {
    const repository = { type: "git", url: "git+https://github.com/Danilqa/node-file-router.git" };
    respond(200, { name: "node-file-router", version: "1.0.0", repository });

    await expect(fetchLatestManifest("node-file-router")).resolves.toEqual({ name: "node-file-router", repository });
    expect(requestedUrl()).toBe("https://registry.npmjs.org/node-file-router/latest");
  });

  it("puts a scoped package in the path as it is", async () => {
    respond(200, { name: "@raycast/api" });

    await expect(fetchLatestManifest("@raycast/api")).resolves.toEqual({ name: "@raycast/api" });
    expect(requestedUrl()).toBe("https://registry.npmjs.org/@raycast/api/latest");
  });

  it("maps an unknown package to NotFoundError", async () => {
    respond(404, "Not Found");

    await expect(fetchLatestManifest("nope")).rejects.toThrow(NotFoundError);
  });

  it("maps a document without a name to RequestError", async () => {
    respond(200, { version: "1.0.0" });

    await expect(fetchLatestManifest("odd")).rejects.toThrow(RequestError);
  });
});

describe("fetchGitHubRepo", () => {
  const repoBody = { full_name: "Danilqa/node-file-router", stargazers_count: 207 };

  it("requests the repository anonymously and returns stars, name and etag", async () => {
    respond(200, repoBody, { ETag: 'W/"abc"' });

    await expect(fetchGitHubRepo(REPO, {})).resolves.toEqual({
      modified: true,
      stars: 207,
      fullName: "Danilqa/node-file-router",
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
      fullName: "Danilqa/node-file-router",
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
    expect((error as RateLimitedError).retryAt).toBe(reset * 1000);
  });

  it("maps 403 with no remaining requests and no reset time to one hour from now", async () => {
    respond(403, { message: "API rate limit exceeded" }, { "x-ratelimit-remaining": "0" });

    const error = await fetchGitHubRepo(REPO, {}).catch((e: unknown) => e);
    expect((error as RateLimitedError).retryAt).toBe(NOW + HOUR);
  });

  it("maps 429 with Retry-After to RateLimitedError", async () => {
    respond(429, { message: "secondary rate limit" }, { "Retry-After": "60", "x-ratelimit-remaining": "12" });

    const error = await fetchGitHubRepo(REPO, {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as RateLimitedError).retryAt).toBe(NOW + 60_000);
  });

  it("maps a bare 429 to RateLimitedError one hour from now", async () => {
    respond(429, { message: "Too Many Requests" });

    const error = await fetchGitHubRepo(REPO, {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as RateLimitedError).retryAt).toBe(NOW + HOUR);
  });

  it("maps 429 with Retry-After as an HTTP date to RateLimitedError at that date", async () => {
    const retryAt = NOW + 30 * 60 * 1000;
    respond(429, { message: "secondary rate limit" }, { "Retry-After": new Date(retryAt).toUTCString() });

    const error = await fetchGitHubRepo(REPO, {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as RateLimitedError).retryAt).toBe(retryAt);
  });

  it("maps 429 with no remaining requests to RateLimitedError at the reset time", async () => {
    const reset = Math.floor(NOW / 1000) + 900;
    respond(429, { message: "rate limit" }, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": `${reset}` });

    const error = await fetchGitHubRepo(REPO, {}).catch((e: unknown) => e);
    expect((error as RateLimitedError).retryAt).toBe(reset * 1000);
  });

  it("maps 403 that is not a rate limit to RequestError", async () => {
    respond(403, { message: "Forbidden" }, { "x-ratelimit-remaining": "42" });

    await expect(fetchGitHubRepo(REPO, {})).rejects.toThrow(new RequestError("GitHub answered 403"));
  });

  it("maps a server error to RequestError", async () => {
    respond(500, "oops");

    await expect(fetchGitHubRepo(REPO, {})).rejects.toThrow(new RequestError("GitHub answered 500"));
  });

  it("maps a network failure to RequestError", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    await expect(fetchGitHubRepo(REPO, {})).rejects.toThrow(new RequestError("GitHub did not respond"));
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

    await expect(fetchUnghStars(REPO)).rejects.toThrow(new RequestError("ungh.cc answered 502"));
  });

  it("maps 429 to RateLimitedError", async () => {
    respond(429, "Too Many Requests");

    const error = await fetchUnghStars(REPO).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as RateLimitedError).retryAt).toBe(NOW + HOUR);
  });
});

describe("fetchRepoPackageJson", () => {
  it("returns the name and private flag of the default branch's package.json", async () => {
    respond(200, { name: "node-file-router", private: false, version: "1.0.0" });

    await expect(fetchRepoPackageJson(REPO)).resolves.toEqual({ name: "node-file-router", private: false });
    expect(requestedUrl()).toBe("https://raw.githubusercontent.com/Danilqa/node-file-router/HEAD/package.json");
  });

  it("drops fields of the wrong type", async () => {
    respond(200, { name: 42, private: "yes" });

    await expect(fetchRepoPackageJson(REPO)).resolves.toEqual({});
  });

  it("returns undefined when there is no package.json", async () => {
    respond(404, "404: Not Found");

    await expect(fetchRepoPackageJson(REPO)).resolves.toBeUndefined();
  });

  it("returns undefined when package.json is not valid JSON", async () => {
    respond(200, "{ name: oops");

    await expect(fetchRepoPackageJson(REPO)).resolves.toBeUndefined();
  });

  it("maps a server error to RequestError", async () => {
    respond(503, "busy");

    await expect(fetchRepoPackageJson(REPO)).rejects.toThrow(new RequestError("GitHub answered 503"));
  });

  it("maps 429 to RateLimitedError", async () => {
    respond(429, "Too Many Requests", { "Retry-After": "300" });

    const error = await fetchRepoPackageJson(REPO).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as RateLimitedError).retryAt).toBe(NOW + 300_000);
  });
});
