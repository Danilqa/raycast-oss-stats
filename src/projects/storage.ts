import { LocalStorage } from "@raycast/api";
import { MAX_PROJECTS } from "./constants";
import { isSameRepo } from "./repository-url";
import type { GitHubRepo, Project } from "./types";

const PROJECTS_KEY = "projects:v1";

/** What is known of a project to add: from the typed input alone, or the resolved project. */
export interface ProjectIdentity {
  id?: string;
  name: string;
  npmPackage?: string;
  github?: GitHubRepo;
}

export class DuplicateProjectError extends Error {
  constructor(project: Pick<Project, "name">) {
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
    return Array.isArray(projects) ? projects.filter(isStoredProject) : [];
  } catch {
    return [];
  }
}

function isStoredProject(value: unknown): value is Project {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "name" in value &&
    typeof value.name === "string"
  );
}

/** Resolves with the stored list when `project` may be added; rejects as `addProject` would. */
export async function ensureCanAdd(project: ProjectIdentity): Promise<Project[]> {
  const projects = await loadProjects();
  if (projects.some((stored) => isSameProject(stored, project))) {
    throw new DuplicateProjectError(project);
  }
  if (projects.length >= MAX_PROJECTS) {
    throw new ProjectLimitError();
  }
  return projects;
}

export async function addProject(project: Project): Promise<Project[]> {
  const projects = await ensureCanAdd(project);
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
  const moving = projects[from];
  const other = projects[to];
  if (moving === undefined || other === undefined) {
    return projects;
  }
  const reordered = [...projects];
  reordered[from] = other;
  reordered[to] = moving;
  return saveProjects(reordered);
}

async function saveProjects(projects: Project[]): Promise<Project[]> {
  await LocalStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
  return projects;
}

function isSameProject(a: Project, b: ProjectIdentity): boolean {
  return (
    a.id === b.id ||
    (a.npmPackage !== undefined && a.npmPackage.toLowerCase() === b.npmPackage?.toLowerCase()) ||
    (a.github !== undefined && b.github !== undefined && isSameRepo(a.github, b.github))
  );
}
