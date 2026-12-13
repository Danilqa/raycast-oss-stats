import { describe, expect, it } from "vitest";
import { formatTimestamp, HOUR_MS, MINUTE_MS } from "./date-time";

describe("durations", () => {
  it("count milliseconds", () => {
    expect(MINUTE_MS).toBe(60_000);
    expect(HOUR_MS).toBe(3_600_000);
  });
});

describe("formatTimestamp", () => {
  it("shows the local date and time", () => {
    const local = new Date(2026, 11, 13, 14, 5).getTime();

    expect(formatTimestamp(local)).toMatch(/^Dec 13, 2026, 2:05\sPM$/);
  });
});
