export interface GitHubRepo {
  owner: string;
  repo: string;
}
export interface Project {
  /** "npm:<package>" when the project has an npm package, else "github:<owner>/<repo>"; lower-cased. */
  id: string;
  /** Shown in the UI: the npm package name, else the repository name. */
  name: string;
  npmPackage?: string;
  github?: GitHubRepo;
  addedAt: number;
}

export const MAX_PROJECTS = 12;

export function projectId(identity: { npmPackage?: string; github?: GitHubRepo }): string {
  if (identity.npmPackage) {
    return `npm:${identity.npmPackage}`.toLowerCase();
  }
  if (identity.github) {
    return `github:${identity.github.owner}/${identity.github.repo}`.toLowerCase();
  }
  throw new Error("A project needs an npm package or a GitHub repository");
}

export function isSameRepo(a: GitHubRepo, b: GitHubRepo): boolean {
  return a.owner.toLowerCase() === b.owner.toLowerCase() && a.repo.toLowerCase() === b.repo.toLowerCase();
}
