import { describe, expect, it } from "vitest";
import { checkIsRecord } from "./json";

describe("checkIsRecord", () => {
  it("accepts a plain object", () => {
    expect(checkIsRecord({ name: "x" })).toBe(true);
  });

  it.each([
    ["null", null],
    ["a list", []],
    ["text", "x"],
    ["a number", 1],
  ])("rejects %s", (_, value) => {
    expect(checkIsRecord(value)).toBe(false);
  });
});
