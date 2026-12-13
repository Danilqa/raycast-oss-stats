import { describe, expect, it } from "vitest";
import { throwUnreachable } from "./unreachable";

describe("throwUnreachable", () => {
  it("throws with the value the types ruled out", () => {
    expect(() => {
      Reflect.apply(throwUnreachable, undefined, ["gitlab"]);
    }).toThrow('Unexpected value: "gitlab"');
  });
});
