import { describe, expect, it } from "vitest";
import { formatTimestamp } from "./date-time";

describe("formatTimestamp", () => {
  it("shows the local date and time", () => {
    const local = new Date(2026, 11, 13, 14, 5).getTime();

    expect(formatTimestamp(local)).toMatch(/^Dec 13, 2026, 2:05\sPM$/);
  });
});
