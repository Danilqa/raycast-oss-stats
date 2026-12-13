import { describe, expect, it } from "vitest";
import { getErrorMessage, toError } from "./error";

describe("getErrorMessage", () => {
  it("reads the message of an error and the text of anything else", () => {
    expect(getErrorMessage(new Error("npm returned an error (500)"))).toBe("npm returned an error (500)");
    expect(getErrorMessage("offline")).toBe("offline");
  });
});

describe("toError", () => {
  it("keeps an error and wraps anything else", () => {
    const error = new Error("npm returned an error (500)");

    expect(toError(error)).toBe(error);
    expect(toError("offline")).toEqual(new Error("offline"));
  });
});
