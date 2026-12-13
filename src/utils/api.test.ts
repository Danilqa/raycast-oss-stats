import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { get } from "./api";
import { makeFetchMock } from "./mocks";

const PACKAGE_URL = "https://registry.npmjs.org/x/latest";

const { fetchMock, respond, requestedInit } = makeFetchMock();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("timeout and cancellation", () => {
  it("gives every request an 8 second timeout", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    respond(200, { name: "x" });

    await get(PACKAGE_URL, "npm", undefined);
    expect(timeout).toHaveBeenCalledWith(8000);
    expect(requestedInit().signal).toBeInstanceOf(AbortSignal);
  });

  it("aborts the request when the caller's signal aborts", async () => {
    const controller = new AbortController();
    respond(200, { name: "x" });

    await get(PACKAGE_URL, "npm", controller.signal);
    controller.abort();
    expect(requestedInit().signal?.aborted).toBe(true);
  });

  it("rethrows the caller's abort instead of reporting a failed request", async () => {
    const controller = new AbortController();
    controller.abort(new Error("cancelled"));
    fetchMock.mockRejectedValueOnce(new DOMException("aborted", "AbortError"));

    await expect(get(PACKAGE_URL, "npm", controller.signal)).rejects.toThrow("cancelled");
  });
});
