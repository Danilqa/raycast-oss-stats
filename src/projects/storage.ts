import { LocalStorage } from "@raycast/api";
import { GitHubRepo, MAX_PROJECTS, Project } from "./types";

const PROJECTS_KEY = "projects:v1";

export class DuplicateProjectError extends Error {
  constructor(project: Project) {
    super(`${project.name} is already in your list`);
    this.name = "DuplicateProjectError";
  }
}

export class ProjectLimitError extends Error {
  constructor() {
    super(`You can track up to ${MAX_PROJECTS} projects. Remove one to add another.`);
    this.name = "ProjectLimitError";
  }
}

export async function loadProjects(): Promise<Project[]> {
  const stored = await LocalStorage.getItem<string>(PROJECTS_KEY);
  if (stored === undefined) {
    return [];
  }
  try {
    const projects: unknown = JSON.parse(stored);
    return Array.isArray(projects) ? projects : [];
  } catch {
    return [];
  }
}

export async function addProject(project: Project): Promise<Project[]> {
  const projects = await loadProjects();
  if (projects.some((stored) => isSameProject(stored, project))) {
    throw new DuplicateProjectError(project);
  }
  if (projects.length >= MAX_PROJECTS) {
    throw new ProjectLimitError();
  }
  return saveProjects([...projects, project]);
}

export async function removeProject(id: string): Promise<Project[]> {
  const projects = await loadProjects();
  return saveProjects(projects.filter((project) => project.id !== id));
}

export async function moveProject(id: string, direction: "up" | "down"): Promise<Project[]> {
  const projects = await loadProjects();
  const from = projects.findIndex((project) => project.id === id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from === -1 || to < 0 || to >= projects.length) {
    return projects;
  }
  const reordered = [...projects];
  [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
  return saveProjects(reordered);
}

async function saveProjects(projects: Project[]): Promise<Project[]> {
  await LocalStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
  return projects;
}

function isSameProject(a: Project, b: Project): boolean {
  return (
    a.id === b.id ||
    (a.npmPackage !== undefined && a.npmPackage.toLowerCase() === b.npmPackage?.toLowerCase()) ||
    (a.github !== undefined && b.github !== undefined && isSameRepo(a.github, b.github))
  );
}

function isSameRepo(a: GitHubRepo, b: GitHubRepo): boolean {
  return a.owner.toLowerCase() === b.owner.toLowerCase() && a.repo.toLowerCase() === b.repo.toLowerCase();
}
