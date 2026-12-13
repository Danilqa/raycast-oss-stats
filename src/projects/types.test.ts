import { describe, expect, it } from "vitest";
import { isSameRepo, projectId } from "./types";

describe("projectId", () => {
  it.each([
    [{ npmPackage: "node-file-router" }, "npm:node-file-router"],
    [{ npmPackage: "@Raycast/API" }, "npm:@raycast/api"],
    [{ npmPackage: "react", github: { owner: "facebook", repo: "react" } }, "npm:react"],
    [{ github: { owner: "Danilqa", repo: "Node-File-Router" } }, "github:danilqa/node-file-router"],
  ])("%o → %s", (identity, expected) => {
    expect(projectId(identity)).toBe(expected);
  });

  it("throws when the project has neither an npm package nor a GitHub repo", () => {
    expect(() => projectId({})).toThrow();
  });
});

describe("isSameRepo", () => {
  it("matches owner and repo ignoring case", () => {
    expect(
      isSameRepo({ owner: "Danilqa", repo: "node-file-router" }, { owner: "danilqa", repo: "Node-File-Router" }),
    ).toBe(true);
  });

  it.each([[{ owner: "other", repo: "node-file-router" }], [{ owner: "Danilqa", repo: "router" }]])(
    "tells %o apart",
    (other) => {
      expect(isSameRepo({ owner: "Danilqa", repo: "node-file-router" }, other)).toBe(false);
    },
  );
});
