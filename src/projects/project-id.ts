import type { ProjectSources } from "./types";

export function projectId(identity: ProjectSources): string {
  if (identity.npmPackage) {
    return `npm:${identity.npmPackage}`.toLowerCase();
  }
  if (identity.github) {
    return `github:${identity.github.owner}/${identity.github.repo}`.toLowerCase();
  }
  throw new Error("A project needs an npm package or a GitHub repository");
}
