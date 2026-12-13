import type { GitHubRepo, Project } from "./types";

export function makeNpmProject(name: string, github?: GitHubRepo): Project {
  return { id: `npm:${name}`.toLowerCase(), name, npmPackage: name, github, addedAt: 1 };
}

export function makeGitHubProject(owner: string, repo: string): Project {
  return { id: `github:${owner}/${repo}`.toLowerCase(), name: repo, github: { owner, repo }, addedAt: 1 };
}
