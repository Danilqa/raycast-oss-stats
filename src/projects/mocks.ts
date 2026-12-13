import type { GitHubRepo, Project } from "./types";

export function makeNpmProject(name: string, github?: GitHubRepo): Project {
  const project: Project = { id: `npm:${name}`.toLowerCase(), name, npmPackage: name, addedAt: 1 };
  return github === undefined ? project : { ...project, github };
}

export function makeGitHubProject(owner: string, repo: string): Project {
  return { id: `github:${owner}/${repo}`.toLowerCase(), name: repo, github: { owner, repo }, addedAt: 1 };
}
