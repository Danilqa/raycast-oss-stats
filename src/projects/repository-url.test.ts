import { describe, expect, it } from "vitest";
import { checkIsSameRepo, parseGitHubRepository } from "./repository-url";
import type { GitHubRepo } from "./types";

describe("parseGitHubRepository", () => {
  it.each<[string, unknown, GitHubRepo]>([
    ["git+https URL", "git+https://github.com/o/r.git", { owner: "o", repo: "r" }],
    ["https URL", "https://github.com/o/r", { owner: "o", repo: "r" }],
    ["http URL", "http://github.com/o/r", { owner: "o", repo: "r" }],
    ["git URL", "git://github.com/o/r.git", { owner: "o", repo: "r" }],
    ["scp-like SSH", "git@github.com:o/r.git", { owner: "o", repo: "r" }],
    ["ssh URL", "ssh://git@github.com/o/r.git", { owner: "o", repo: "r" }],
    ["git+ssh URL", "git+ssh://git@github.com/o/r.git", { owner: "o", repo: "r" }],
    ["ssh URL with a colon after the host", "ssh://git@github.com:o/r.git", { owner: "o", repo: "r" }],
    ["git+ssh URL with a colon after the host", "git+ssh://git@github.com:o/r.git", { owner: "o", repo: "r" }],
    ["old-style ssh URL with a fragment", "git+ssh://git@github.com:o/r.git#v1.0.0", { owner: "o", repo: "r" }],
    ["old-style ssh URL with a numeric owner", "ssh://git@github.com:1234/r.git", { owner: "1234", repo: "r" }],
    ["ssh URL with a port", "ssh://git@github.com:22/o/r.git", { owner: "o", repo: "r" }],
    ["github: shorthand", "github:o/r", { owner: "o", repo: "r" }],
    ["bare npm shorthand", "o/r", { owner: "o", repo: "r" }],
    ["trailing slash", "https://github.com/o/r/", { owner: "o", repo: "r" }],
    ["extra path", "https://github.com/o/r/tree/main/packages/x", { owner: "o", repo: "r" }],
    ["fragment", "git+https://github.com/o/r.git#main", { owner: "o", repo: "r" }],
    ["fragment on shorthand", "github:o/r#main", { owner: "o", repo: "r" }],
    ["www host", "https://www.github.com/o/r", { owner: "o", repo: "r" }],
    ["original case", "https://github.com/Danilqa/Node-File-Router", { owner: "Danilqa", repo: "Node-File-Router" }],
    ["dots in repo name", "https://github.com/o/r.js", { owner: "o", repo: "r.js" }],
    ["dots and .git", "git+https://github.com/o/r.js.git", { owner: "o", repo: "r.js" }],
    ["object with url", { type: "git", url: "git+https://github.com/o/r.git" }, { owner: "o", repo: "r" }],
    [
      "object with url and directory",
      { type: "git", url: "https://github.com/o/r", directory: "packages/x" },
      { owner: "o", repo: "r" },
    ],
  ])("%s", (_, repository, expected) => {
    expect(parseGitHubRepository(repository)).toEqual(expected);
  });

  it.each<[string, unknown]>([
    ["gitlab shorthand", "gitlab:o/r"],
    ["gitlab URL", "https://gitlab.com/o/r"],
    ["bitbucket shorthand", "bitbucket:o/r"],
    ["look-alike host", "https://github.com.example.com/o/r"],
    ["unsupported scheme", "ftp://github.com/o/r"],
    ["old-style ssh URL to another host", "ssh://git@gitlab.com:o/r.git"],
    ["https URL with a colon after the host", "https://github.com:o/r"],
    ["object without url", { type: "git" }],
    ["object with non-string url", { url: 42 }],
    ["number", 42],
    ["null", null],
    ["undefined", undefined],
    ["empty string", ""],
    ["host only", "https://github.com"],
    ["owner only", "https://github.com/o"],
    ["only .git as repo", "https://github.com/o/.git"],
    ["shorthand with extra segment", "o/r/x"],
    ["spaces", "o / r"],
    ["invalid owner", "@scope/name"],
    ["not a URL", "not a repository"],
  ])("%s → undefined", (_, repository) => {
    expect(parseGitHubRepository(repository)).toBeUndefined();
  });
});

describe("checkIsSameRepo", () => {
  it("matches owner and repo ignoring case", () => {
    expect(
      checkIsSameRepo({ owner: "Danilqa", repo: "node-file-router" }, { owner: "danilqa", repo: "Node-File-Router" }),
    ).toBe(true);
  });

  it.each([[{ owner: "other", repo: "node-file-router" }], [{ owner: "Danilqa", repo: "router" }]])(
    "tells %o apart",
    (other) => {
      expect(checkIsSameRepo({ owner: "Danilqa", repo: "node-file-router" }, other)).toBe(false);
    },
  );
});
