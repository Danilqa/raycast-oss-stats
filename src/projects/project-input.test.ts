import { describe, expect, it } from "vitest";
import { parseProjectInput } from "./project-input";
import type { GitHubRepo } from "./types";

describe("parseProjectInput", () => {
  it.each<[string, string, string]>([
    ["npm page URL", "https://www.npmjs.com/package/node-file-router", "node-file-router"],
    ["npm page URL without www", "https://npmjs.com/package/node-file-router", "node-file-router"],
    ["scoped npm page URL", "https://npmjs.com/package/@raycast/api", "@raycast/api"],
    ["npm page URL with version", "https://www.npmjs.com/package/node-file-router/v/1.2.3", "node-file-router"],
    ["scoped npm page URL with version", "https://www.npmjs.com/package/@raycast/api/v/1.2.3", "@raycast/api"],
    [
      "npm page URL with query",
      "https://www.npmjs.com/package/node-file-router?activeTab=versions",
      "node-file-router",
    ],
    ["scoped name", "@raycast/api", "@raycast/api"],
    ["bare name", "node-file-router", "node-file-router"],
    ["short bare name", "react", "react"],
    ["bare name with dot", "lodash.merge", "lodash.merge"],
    ["surrounding whitespace", "  react \n", "react"],
  ])("%s → npm", (_, text, name) => {
    expect(parseProjectInput(text)).toEqual({ kind: "npm", name });
  });

  it.each<[string, string, GitHubRepo]>([
    ["https URL", "https://github.com/Danilqa/node-file-router", { owner: "Danilqa", repo: "node-file-router" }],
    ["http URL", "http://github.com/o/r", { owner: "o", repo: "r" }],
    ["www URL", "https://www.github.com/o/r", { owner: "o", repo: "r" }],
    ["URL with extra path", "https://github.com/o/r/tree/main/packages/x", { owner: "o", repo: "r" }],
    ["URL with trailing slash", "https://github.com/o/r/", { owner: "o", repo: "r" }],
    ["URL with fragment", "https://github.com/o/r#readme", { owner: "o", repo: "r" }],
    ["clone URL", "https://github.com/o/r.git", { owner: "o", repo: "r" }],
    ["git+https URL", "git+https://github.com/o/r.git", { owner: "o", repo: "r" }],
    ["git URL", "git://github.com/o/r.git", { owner: "o", repo: "r" }],
    ["scp-like SSH", "git@github.com:o/r.git", { owner: "o", repo: "r" }],
    ["ssh URL", "ssh://git@github.com/o/r.git", { owner: "o", repo: "r" }],
    ["git+ssh URL", "git+ssh://git@github.com/o/r.git", { owner: "o", repo: "r" }],
    ["github: shorthand", "github:o/r", { owner: "o", repo: "r" }],
    ["owner/repo", "Danilqa/node-file-router", { owner: "Danilqa", repo: "node-file-router" }],
    ["owner/repo with dots", "o/r.js", { owner: "o", repo: "r.js" }],
    ["surrounding whitespace", "\t o/r  ", { owner: "o", repo: "r" }],
  ])("%s → github", (_, text, repo) => {
    expect(parseProjectInput(text)).toEqual({ kind: "github", repo });
  });

  it.each<[string, string]>([
    ["empty", ""],
    ["whitespace only", "   "],
    ["spaces inside", "node file router"],
    ["spaces inside owner/repo", "o / r"],
    ["other URL", "https://example.com/package/react"],
    ["gitlab URL", "https://gitlab.com/o/r"],
    ["gitlab shorthand", "gitlab:o/r"],
    ["npm URL that is not a package page", "https://www.npmjs.com/search?q=react"],
    ["npm package URL without a name", "https://www.npmjs.com/package/"],
    ["npm URL with an invalid name", "https://www.npmjs.com/package/@scope"],
    ["scope without name", "@scope"],
    ["scope with empty name", "@scope/"],
    ["name starting with a dot", ".hidden"],
    ["name starting with an underscore", "_private"],
    ["too many segments", "a/b/c"],
  ])("%s → undefined", (_, text) => {
    expect(parseProjectInput(text)).toBeUndefined();
  });
});
