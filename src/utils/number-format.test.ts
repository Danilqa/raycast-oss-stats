import { describe, expect, it } from "vitest";
import { formatCount, formatExactCount } from "./number-format";

describe("formatCount", () => {
  it.each([
    [0, "0"],
    [207, "207"],
    [999, "999"],
    [1000, "1K"],
    [90088, "90.1K"],
    [1204331, "1.2M"],
    [3_000_000_000, "3B"],
  ])("formats %d as %s", (count, text) => {
    expect(formatCount(count)).toBe(text);
  });
});

describe("formatExactCount", () => {
  it.each([
    [207, "star", "207 stars"],
    [1, "star", "1 star"],
    [0, "star", "0 stars"],
    [90088, "download", "90,088 downloads"],
    [1, "download", "1 download"],
  ])("formats %d %s as %s", (count, noun, text) => {
    expect(formatExactCount(count, noun)).toBe(text);
  });
});
