import { LocalStorage } from "@raycast/api";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addProject,
  DuplicateProjectError,
  ensureCanAdd,
  loadProjects,
  moveProject,
  ProjectLimitError,
  removeProject,
} from "./storage";
import type { Project } from "./types";
import { MAX_PROJECTS } from "./types";

const items = vi.hoisted(() => new Map<string, string>());

vi.mock("@raycast/api", () => ({
  LocalStorage: {
    getItem: async (key: string) => items.get(key),
    setItem: async (key: string, value: string) => {
      items.set(key, value);
    },
    removeItem: async (key: string) => {
      items.delete(key);
    },
  },
}));

const KEY = "projects:v1";

function npmProject(name: string, github?: Project["github"]): Project {
  return { id: `npm:${name}`.toLowerCase(), name, npmPackage: name, github, addedAt: 1 };
}

function githubProject(owner: string, repo: string): Project {
  return { id: `github:${owner}/${repo}`.toLowerCase(), name: repo, github: { owner, repo }, addedAt: 1 };
}

async function store(projects: Project[]) {
  await LocalStorage.setItem(KEY, JSON.stringify(projects));
}

async function storedIds(): Promise<string[]> {
  return (JSON.parse(items.get(KEY) ?? "[]") as Project[]).map((project) => project.id);
}

const ids = (projects: Project[]) => projects.map((project) => project.id);

beforeEach(() => {
  items.clear();
});

describe("loadProjects", () => {
  it("returns an empty list when nothing is stored", async () => {
    expect(await loadProjects()).toEqual([]);
  });

  it("returns an empty list when the stored value is not JSON", async () => {
    await LocalStorage.setItem(KEY, "{not json");
    expect(await loadProjects()).toEqual([]);
  });

  it("returns an empty list when the stored JSON is not a list", async () => {
    await LocalStorage.setItem(KEY, JSON.stringify({ id: "npm:react" }));
    expect(await loadProjects()).toEqual([]);
  });

  it("keeps only the stored elements that have a string id and name", async () => {
    const valid = npmProject("react");
    await LocalStorage.setItem(KEY, JSON.stringify([null, 1, {}, { id: 2, name: "x" }, { id: "x" }, valid]));
    expect(await loadProjects()).toEqual([valid]);
  });

  it("returns the stored projects in order", async () => {
    const projects = [npmProject("react"), githubProject("o", "r")];
    await store(projects);
    expect(await loadProjects()).toEqual(projects);
  });
});

describe("addProject", () => {
  it("appends the project and stores the list", async () => {
    await store([npmProject("react")]);

    const projects = await addProject(githubProject("o", "r"));

    expect(ids(projects)).toEqual(["npm:react", "github:o/r"]);
    expect(await storedIds()).toEqual(["npm:react", "github:o/r"]);
  });

  it("adds to empty storage", async () => {
    expect(ids(await addProject(npmProject("react")))).toEqual(["npm:react"]);
  });

  it.each<[string, Project, Project]>([
    ["the same id", npmProject("react"), npmProject("react")],
    [
      "the same npm package",
      npmProject("react"),
      { ...githubProject("facebook", "react"), npmPackage: "react", id: "npm:react-copy" },
    ],
    [
      "the same GitHub repo",
      npmProject("node-file-router", { owner: "Danilqa", repo: "node-file-router" }),
      githubProject("Danilqa", "node-file-router"),
    ],
    [
      "the same GitHub repo in another case",
      githubProject("Danilqa", "Node-File-Router"),
      { ...githubProject("danilqa", "node-file-router"), id: "github:other" },
    ],
  ])("rejects a project with %s", async (_, stored, added) => {
    await store([stored]);

    await expect(addProject(added)).rejects.toBeInstanceOf(DuplicateProjectError);
    expect(await storedIds()).toEqual([stored.id]);
  });

  it("gives the duplicate error a readable message", async () => {
    await store([npmProject("react")]);

    await expect(addProject(npmProject("react"))).rejects.toThrow("react is already in your list");
  });

  it(`rejects a project when ${MAX_PROJECTS} are stored`, async () => {
    const full = Array.from({ length: MAX_PROJECTS }, (_, index) => npmProject(`package-${index}`));
    await store(full);

    const added = addProject(npmProject("one-too-many"));

    await expect(added).rejects.toBeInstanceOf(ProjectLimitError);
    await expect(added).rejects.toThrow(`You can track up to ${MAX_PROJECTS} projects`);
    expect(await storedIds()).toEqual(ids(full));
  });

  it("accepts the last project that fits", async () => {
    await store(Array.from({ length: MAX_PROJECTS - 1 }, (_, index) => npmProject(`package-${index}`)));

    expect(await addProject(npmProject("last"))).toHaveLength(MAX_PROJECTS);
  });
});

describe("ensureCanAdd", () => {
  it("returns the stored list when the project can be added", async () => {
    const stored = [npmProject("react")];
    await store(stored);

    expect(await ensureCanAdd({ name: "vue", npmPackage: "vue" })).toEqual(stored);
  });

  it("rejects a package already stored, by its name alone and ignoring case", async () => {
    await store([npmProject("JSONStream")]);

    await expect(ensureCanAdd({ name: "jsonstream", npmPackage: "jsonstream" })).rejects.toThrow(
      new DuplicateProjectError({ name: "jsonstream" }),
    );
  });

  it("rejects a repository already stored, by owner and repo alone", async () => {
    await store([npmProject("node-file-router", { owner: "Danilqa", repo: "node-file-router" })]);

    await expect(
      ensureCanAdd({ name: "node-file-router", github: { owner: "danilqa", repo: "Node-File-Router" } }),
    ).rejects.toBeInstanceOf(DuplicateProjectError);
  });

  it("rejects a project whose id is already stored", async () => {
    await store([githubProject("o", "r")]);

    await expect(ensureCanAdd({ id: "github:o/r", name: "r" })).rejects.toBeInstanceOf(DuplicateProjectError);
  });

  it(`rejects any project when ${MAX_PROJECTS} are stored`, async () => {
    await store(Array.from({ length: MAX_PROJECTS }, (_, i) => npmProject(`p${i}`)));

    await expect(ensureCanAdd({ name: "vue", npmPackage: "vue" })).rejects.toBeInstanceOf(ProjectLimitError);
  });

  it("reports a duplicate before the limit, like addProject", async () => {
    await store(Array.from({ length: MAX_PROJECTS }, (_, i) => npmProject(`p${i}`)));

    await expect(ensureCanAdd({ name: "p0", npmPackage: "p0" })).rejects.toBeInstanceOf(DuplicateProjectError);
  });
});

describe("removeProject", () => {
  it("removes the project with the id and stores the list", async () => {
    await store([npmProject("a"), npmProject("b"), npmProject("c")]);

    const projects = await removeProject("npm:b");

    expect(ids(projects)).toEqual(["npm:a", "npm:c"]);
    expect(await storedIds()).toEqual(["npm:a", "npm:c"]);
  });

  it("leaves the list unchanged for an unknown id", async () => {
    await store([npmProject("a")]);

    expect(ids(await removeProject("npm:missing"))).toEqual(["npm:a"]);
  });
});

describe("moveProject", () => {
  beforeEach(async () => {
    await store([npmProject("a"), npmProject("b"), npmProject("c")]);
  });

  it.each<[string, "up" | "down", string[]]>([
    ["npm:b", "up", ["npm:b", "npm:a", "npm:c"]],
    ["npm:b", "down", ["npm:a", "npm:c", "npm:b"]],
    ["npm:a", "up", ["npm:a", "npm:b", "npm:c"]],
    ["npm:c", "down", ["npm:a", "npm:b", "npm:c"]],
    ["npm:missing", "up", ["npm:a", "npm:b", "npm:c"]],
  ])("moves %s %s", async (id, direction, expected) => {
    expect(ids(await moveProject(id, direction))).toEqual(expected);
    expect(await storedIds()).toEqual(expected);
  });
});
