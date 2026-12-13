import { describe, expect, it, vi } from "vitest";
import { RequestError } from "../utils/api";
import { NPM_STATS_START, refreshDownloads, totalDownloads } from "./downloads";
import type { fetchDownloads } from "./requests";
import type { DownloadsSnapshot } from "./types";

const REFERENCE: Record<string, number> = { "2023": 549, "2024": 8572, "2025": 5502, "2026": 75465, "2027": 40 };

type FetchRange = typeof fetchDownloads;

function fakeFetchRange() {
  return vi.fn<FetchRange>((_pkg, start) => Promise.resolve(REFERENCE[start.slice(0, 4)] ?? 0));
}

const requestedRanges = (fetchRange: ReturnType<typeof fakeFetchRange>) =>
  fetchRange.mock.calls.map(([, start, end]) => `${start}:${end}`);

const FIRST_SYNC = Date.UTC(2026, 11, 13, 9, 0);

describe("refreshDownloads", () => {
  it("fetches every calendar year since npm started counting on the first sync", async () => {
    const fetchRange = fakeFetchRange();

    const snapshot = await refreshDownloads("node-file-router", undefined, FIRST_SYNC, fetchRange);

    expect(requestedRanges(fetchRange)).toEqual([
      `${NPM_STATS_START}:2015-12-31`,
      "2016-01-01:2016-12-31",
      "2017-01-01:2017-12-31",
      "2018-01-01:2018-12-31",
      "2019-01-01:2019-12-31",
      "2020-01-01:2020-12-31",
      "2021-01-01:2021-12-31",
      "2022-01-01:2022-12-31",
      "2023-01-01:2023-12-31",
      "2024-01-01:2024-12-31",
      "2025-01-01:2025-12-31",
      "2026-01-01:2026-12-31",
    ]);
    expect(fetchRange.mock.calls.every(([pkg]) => pkg === "node-file-router")).toBe(true);
    expect(totalDownloads(snapshot)).toBe(90_088);
    expect(snapshot.fetchedAt).toBe(FIRST_SYNC);
    expect(snapshot.years["2025"]).toEqual({ downloads: 5502, final: true });
    expect(snapshot.years["2026"]).toEqual({ downloads: 75465, final: false });
  });

  it("passes the signal on to every request", async () => {
    const fetchRange = fakeFetchRange();
    const signal = new AbortController().signal;

    await refreshDownloads("node-file-router", undefined, FIRST_SYNC, fetchRange, signal);

    expect(fetchRange.mock.calls.every((call) => call[3] === signal)).toBe(true);
  });

  it("runs the requests one after another", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const fetchRange = vi.fn(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setImmediate(resolve));
      inFlight -= 1;
      return 1;
    });

    await refreshDownloads("node-file-router", undefined, FIRST_SYNC, fetchRange);

    expect(fetchRange).toHaveBeenCalledTimes(12);
    expect(maxInFlight).toBe(1);
  });

  it("refetches only the current year on a later refresh", async () => {
    const previous = await refreshDownloads("node-file-router", undefined, FIRST_SYNC, fakeFetchRange());
    const fetchRange = vi.fn<FetchRange>(() => Promise.resolve(75_500));
    const later = Date.UTC(2026, 11, 13, 21, 0);

    const snapshot = await refreshDownloads("node-file-router", previous, later, fetchRange);

    expect(requestedRanges(fetchRange)).toEqual(["2026-01-01:2026-12-31"]);
    expect(totalDownloads(snapshot)).toBe(90_088 - 75_465 + 75_500);
    expect(snapshot.fetchedAt).toBe(later);
    expect(snapshot.years["2026"]).toEqual({ downloads: 75_500, final: false });
  });

  it("refetches the past and the new year in the first week of January, leaving the past year open", async () => {
    const previous = await refreshDownloads("node-file-router", undefined, FIRST_SYNC, fakeFetchRange());
    const fetchRange = fakeFetchRange();

    const snapshot = await refreshDownloads("node-file-router", previous, Date.UTC(2027, 0, 3, 12, 0), fetchRange);

    expect(requestedRanges(fetchRange)).toEqual(["2026-01-01:2026-12-31", "2027-01-01:2027-12-31"]);
    expect(snapshot.years["2026"]).toEqual({ downloads: 75465, final: false });
    expect(snapshot.years["2027"]).toEqual({ downloads: 40, final: false });
    expect(totalDownloads(snapshot)).toBe(90_128);
  });

  it("closes the past year once it is fetched on or after 8 January", async () => {
    const previous = await refreshDownloads("node-file-router", undefined, FIRST_SYNC, fakeFetchRange());
    const january = await refreshDownloads("node-file-router", previous, Date.UTC(2027, 0, 3), fakeFetchRange());

    const lastOpen = await refreshDownloads(
      "node-file-router",
      january,
      Date.UTC(2027, 0, 7, 23, 59),
      fakeFetchRange(),
    );
    expect(lastOpen.years["2026"]?.final).toBe(false);

    const fetchRange = fakeFetchRange();
    const closed = await refreshDownloads("node-file-router", lastOpen, Date.UTC(2027, 0, 9), fetchRange);
    expect(requestedRanges(fetchRange)).toEqual(["2026-01-01:2026-12-31", "2027-01-01:2027-12-31"]);
    expect(closed.years["2026"]).toEqual({ downloads: 75465, final: true });
    expect(closed.years["2027"]?.final).toBe(false);

    const next = fakeFetchRange();
    await refreshDownloads("node-file-router", closed, Date.UTC(2027, 0, 9, 12), next);
    expect(requestedRanges(next)).toEqual(["2027-01-01:2027-12-31"]);
  });

  it("treats 8 January 00:00 UTC as the first moment a year is final", async () => {
    const snapshot = await refreshDownloads("x", undefined, Date.UTC(2027, 0, 8), fakeFetchRange());

    expect(snapshot.years["2026"]?.final).toBe(true);
    expect(snapshot.years["2027"]?.final).toBe(false);
  });

  it("fills in years missing from an old snapshot", async () => {
    const previous: DownloadsSnapshot = {
      years: { "2024": { downloads: 8572, final: true }, "2025": { downloads: 3000, final: false } },
      fetchedAt: Date.UTC(2025, 5, 1),
    };
    const fetchRange = fakeFetchRange();

    await refreshDownloads("node-file-router", previous, Date.UTC(2027, 1, 1), fetchRange);

    expect(requestedRanges(fetchRange)).toEqual([
      `${NPM_STATS_START}:2015-12-31`,
      "2016-01-01:2016-12-31",
      "2017-01-01:2017-12-31",
      "2018-01-01:2018-12-31",
      "2019-01-01:2019-12-31",
      "2020-01-01:2020-12-31",
      "2021-01-01:2021-12-31",
      "2022-01-01:2022-12-31",
      "2023-01-01:2023-12-31",
      "2025-01-01:2025-12-31",
      "2026-01-01:2026-12-31",
      "2027-01-01:2027-12-31",
    ]);
  });

  it("rejects when any year fails and stops requesting", async () => {
    const fetchRange = vi.fn<FetchRange>((_pkg, start) => {
      if (start.startsWith("2020")) return Promise.reject(new RequestError("npm returned an error (503)"));
      return Promise.resolve(1);
    });

    await expect(refreshDownloads("node-file-router", undefined, FIRST_SYNC, fetchRange)).rejects.toThrow(
      "npm returned an error (503)",
    );
    expect(fetchRange).toHaveBeenCalledTimes(6);
  });

  it("does not change the previous snapshot", async () => {
    const previous = await refreshDownloads("node-file-router", undefined, FIRST_SYNC, fakeFetchRange());
    const before = structuredClone(previous);

    await refreshDownloads("node-file-router", previous, Date.UTC(2027, 0, 9), fakeFetchRange());

    expect(previous).toEqual(before);
  });
});

describe("totalDownloads", () => {
  it("adds up every year", () => {
    expect(
      totalDownloads({
        years: { "2023": { downloads: 549, final: true }, "2024": { downloads: 8572, final: false } },
        fetchedAt: 0,
      }),
    ).toBe(9121);
  });

  it("is zero for an empty snapshot", () => {
    expect(totalDownloads({ years: {}, fetchedAt: 0 })).toBe(0);
  });
});
