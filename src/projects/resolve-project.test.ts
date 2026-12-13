import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchGitHubRepo,
  fetchLatestManifest,
  fetchRepoPackageJson,
  fetchUnghStars,
  NotFoundError,
  RequestError,
} from "../stats/requests";
import type * as RequestsModule from "../stats/requests";
import { resolveProject } from "./resolve-project";

vi.mock("../stats/requests", async (importOriginal) => ({
  ...(await importOriginal<typeof RequestsModule>()),
  fetchLatestManifest: vi.fn(),
  fetchRepoPackageJson: vi.fn(),
  fetchGitHubRepo: vi.fn(),
  fetchUnghStars: vi.fn(),
}));

const manifest = vi.mocked(fetchLatestManifest);
const packageJson = vi.mocked(fetchRepoPackageJson);

const NOW = Date.UTC(2026, 11, 13, 12, 0);
const REPO = { owner: "Danilqa", repo: "node-file-router" };
const STARS_ONLY = { id: "github:danilqa/node-file-router", name: "node-file-router", github: REPO, addedAt: NOW };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  vi.resetAllMocks();
});

afterEach(() => {
  expect(fetchGitHubRepo).not.toHaveBeenCalled();
  expect(fetchUnghStars).not.toHaveBeenCalled();
  vi.useRealTimers();
});

describe("resolveProject from an npm package", () => {
  it("takes the repository from the package manifest", async () => {
    manifest.mockResolvedValueOnce({
      name: "node-file-router",
      repository: { type: "git", url: "git+https://github.com/Danilqa/node-file-router.git" },
    });
    const signal = new AbortController().signal;

    const project = await resolveProject({ kind: "npm", name: "node-file-router" }, signal);

    expect(project).toEqual({
      id: "npm:node-file-router",
      name: "node-file-router",
      npmPackage: "node-file-router",
      github: REPO,
      addedAt: NOW,
    });
    expect(manifest).toHaveBeenCalledWith("node-file-router", signal);
    expect(packageJson).not.toHaveBeenCalled();
  });

  it("tracks downloads only when the manifest names no GitHub repository", async () => {
    manifest.mockResolvedValueOnce({ name: "left-pad", repository: "https://gitlab.com/someone/left-pad" });

    expect(await resolveProject({ kind: "npm", name: "left-pad" })).toEqual({
      id: "npm:left-pad",
      name: "left-pad",
      npmPackage: "left-pad",
      addedAt: NOW,
    });
  });

  it("uses the name from the manifest", async () => {
    manifest.mockResolvedValueOnce({ name: "JSONStream" });

    const project = await resolveProject({ kind: "npm", name: "jsonstream" });

    expect(project.name).toBe("JSONStream");
    expect(project.npmPackage).toBe("JSONStream");
  });

  it("says when there is no such package", async () => {
    manifest.mockRejectedValueOnce(new NotFoundError('No npm package named "nope"'));

    const lookup = resolveProject({ kind: "npm", name: "nope" });

    await expect(lookup).rejects.toThrow('No npm package named "nope"');
    await expect(lookup).rejects.not.toBeInstanceOf(NotFoundError);
  });

  it("passes any other lookup failure on", async () => {
    manifest.mockRejectedValueOnce(new RequestError("npm did not respond"));

    await expect(resolveProject({ kind: "npm", name: "react" })).rejects.toThrow("npm did not respond");
  });
});

describe("resolveProject from a GitHub repository", () => {
  it("adds the package whose repository is this one, ignoring case", async () => {
    packageJson.mockResolvedValueOnce({ name: "node-file-router" });
    manifest.mockResolvedValueOnce({
      name: "node-file-router",
      repository: "github:danilqa/Node-File-Router",
    });
    const signal = new AbortController().signal;

    const project = await resolveProject({ kind: "github", repo: REPO }, signal);

    expect(project).toEqual({
      id: "npm:node-file-router",
      name: "node-file-router",
      npmPackage: "node-file-router",
      github: REPO,
      addedAt: NOW,
    });
    expect(packageJson).toHaveBeenCalledWith(REPO, signal);
    expect(manifest).toHaveBeenCalledWith("node-file-router", signal);
  });

  it("tracks stars only when the package of that name belongs to another repository", async () => {
    packageJson.mockResolvedValueOnce({ name: "router" });
    manifest.mockResolvedValueOnce({ name: "router", repository: "git+https://github.com/pillarjs/router.git" });

    expect(await resolveProject({ kind: "github", repo: REPO })).toEqual(STARS_ONLY);
  });

  it("tracks stars only when the package has no repository", async () => {
    packageJson.mockResolvedValueOnce({ name: "node-file-router" });
    manifest.mockResolvedValueOnce({ name: "node-file-router" });

    expect(await resolveProject({ kind: "github", repo: REPO })).toEqual(STARS_ONLY);
  });

  it("does not look up a private package.json", async () => {
    packageJson.mockResolvedValueOnce({ name: "node-file-router", private: true });

    expect(await resolveProject({ kind: "github", repo: REPO })).toEqual(STARS_ONLY);
    expect(manifest).not.toHaveBeenCalled();
  });

  it("tracks stars only when there is no package.json", async () => {
    packageJson.mockResolvedValueOnce(undefined);

    expect(await resolveProject({ kind: "github", repo: REPO })).toEqual(STARS_ONLY);
    expect(manifest).not.toHaveBeenCalled();
  });

  it("tracks stars only when the package.json has no name", async () => {
    packageJson.mockResolvedValueOnce({});

    expect(await resolveProject({ kind: "github", repo: REPO })).toEqual(STARS_ONLY);
    expect(manifest).not.toHaveBeenCalled();
  });

  it("tracks stars only when the package is not on npm", async () => {
    packageJson.mockResolvedValueOnce({ name: "node-file-router" });
    manifest.mockRejectedValueOnce(new NotFoundError('No npm package named "node-file-router"'));

    expect(await resolveProject({ kind: "github", repo: REPO })).toEqual(STARS_ONLY);
  });

  it("tracks stars only when looking for the package fails", async () => {
    packageJson.mockRejectedValueOnce(new RequestError("GitHub did not respond"));

    expect(await resolveProject({ kind: "github", repo: REPO })).toEqual(STARS_ONLY);
  });

  it("passes a cancellation on instead of settling for stars only", async () => {
    const controller = new AbortController();
    const reason = new DOMException("Cancelled", "AbortError");
    packageJson.mockImplementationOnce(async () => {
      controller.abort(reason);
      throw reason;
    });

    await expect(resolveProject({ kind: "github", repo: REPO }, controller.signal)).rejects.toBe(reason);
  });
});
