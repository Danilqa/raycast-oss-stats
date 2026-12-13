import { describe, expect, it } from "vitest";
import { projectId } from "./project-id";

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
