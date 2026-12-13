import type { GitHubRepo } from "./types";

export function projectId(identity: { npmPackage?: string; github?: GitHubRepo }): string {
  if (identity.npmPackage) {
    return `npm:${identity.npmPackage}`.toLowerCase();
  }
  if (identity.github) {
    return `github:${identity.github.owner}/${identity.github.repo}`.toLowerCase();
  }
  throw new Error("A project needs an npm package or a GitHub repository");
}
