import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError, RateLimitedError, RequestError } from "../utils/api";
import { makeFetchMock } from "../utils/mocks";
import { fetchLatestManifest, fetchRepoPackageJson } from "./requests";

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

    await expect(fetchRepoPackageJson(REPO)).rejects.toThrow(new RequestError("GitHub returned an error (503)"));
  });

  it("maps 429 to RateLimitedError", async () => {
    respond(429, "Too Many Requests", { "Retry-After": "300" });

    const error = await fetchRepoPackageJson(REPO).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect(error).toHaveProperty("retryAt", NOW + 300_000);
  });
});

describe("the caller's signal", () => {
  it("reaches the request of fetchLatestManifest", async () => {
    const controller = new AbortController();
    respond(200, { name: "node-file-router" });

    await fetchLatestManifest("node-file-router", controller.signal);
    controller.abort();
    expect(requestedInit().signal?.aborted).toBe(true);
  });

  it("reaches the request of fetchRepoPackageJson", async () => {
    const controller = new AbortController();
    respond(200, { name: "node-file-router" });

    await fetchRepoPackageJson(REPO, controller.signal);
    controller.abort();
    expect(requestedInit().signal?.aborted).toBe(true);
  });
});
