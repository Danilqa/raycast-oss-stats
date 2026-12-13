import { NotFoundError } from "../utils/api";
import { throwUnreachable } from "../utils/unreachable";
import type { ProjectInput } from "./project-input";
import { projectId } from "./project-id";
import { isSameRepo, parseGitHubRepository } from "./repository-url";
import { fetchLatestManifest, fetchRepoPackageJson } from "./requests";
import type { GitHubRepo, Project } from "./types";

/** Turns what the user typed into a project, without calling api.github.com, so adding spends none of its limit. */
export async function resolveProject(input: ProjectInput, signal?: AbortSignal): Promise<Project> {
  switch (input.kind) {
    case "npm": {
      const manifest = await fetchManifest(input.name, signal);
      return toProject({ npmPackage: manifest.name, github: parseGitHubRepository(manifest.repository) });
    }
    case "github": {
      const npmPackage = await findPackageOf(input.repo, signal);
      return toProject({ npmPackage, github: input.repo });
    }
    default:
      return throwUnreachable(input);
  }
}

async function fetchManifest(name: string, signal: AbortSignal | undefined) {
  try {
    return await fetchLatestManifest(name, signal);
  } catch (error) {
    if (error instanceof NotFoundError) {
      throw new Error(`No npm package named "${name}"`, { cause: error });
    }
    throw error;
  }
}

/** The npm package published from this repository, if its package.json names one whose manifest points back here. */
async function findPackageOf(repo: GitHubRepo, signal: AbortSignal | undefined): Promise<string | undefined> {
  try {
    const packageJson = await fetchRepoPackageJson(repo, signal);
    if (!packageJson?.name || packageJson.private) {
      return undefined;
    }
    const manifest = await fetchLatestManifest(packageJson.name, signal);
    const published = parseGitHubRepository(manifest.repository);
    return published && isSameRepo(published, repo) ? manifest.name : undefined;
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    return undefined;
  }
}

function toProject(identity: { npmPackage?: string; github?: GitHubRepo }): Project {
  const project: Project = {
    id: projectId(identity),
    name: identity.npmPackage ?? identity.github?.repo ?? "",
    addedAt: Date.now(),
  };
  if (identity.npmPackage) {
    project.npmPackage = identity.npmPackage;
  }
  if (identity.github) {
    project.github = identity.github;
  }
  return project;
}
