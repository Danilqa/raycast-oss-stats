import type { ProjectInput } from "../projects/project-input";
import { resolveProject } from "../projects/resolve-project";
import type { ProjectIdentity } from "../projects/storage";
import { addProject, ensureCanAdd } from "../projects/storage";
import type { Project } from "../projects/types";
import { throwUnreachable } from "../utils/unreachable";
import type { RefreshContext } from "./refresh-metric";
import { ADD_PROJECT_BUDGET_MS } from "./refresh-policy";
import { refreshProjectStats } from "./refresh-stats";
import { loadStatsStore, saveProjectStats } from "./storage";
import type { BlockChanges, BlockedUntil, ProjectStats } from "./types";

export interface AddedProject {
  project: Project;
  stats: ProjectStats;
}

/**
 * Resolves the project, fetches its stats once and stores both; undefined when cancelled meanwhile.
 * A project that cannot be added is refused before any request that would be thrown away.
 */
interface AddOptions {
  token?: string | undefined;
  signal: AbortSignal;
}

export async function addTrackedProject(input: ProjectInput, options: AddOptions): Promise<AddedProject | undefined> {
  const { token, signal } = options;
  await ensureCanAdd(identityOf(input));
  const candidate = await resolveProject(input, signal);
  await ensureCanAdd(candidate);
  const { blockedUntil } = await loadStatsStore();
  const now = Date.now();
  const context: RefreshContext = {
    now,
    mode: "manual",
    token,
    blockedUntil: { ...blockedUntil },
    deadline: now + ADD_PROJECT_BUDGET_MS,
  };
  const stats = await refreshProjectStats(candidate, undefined, context, signal);
  if (signal.aborted) {
    return undefined;
  }
  const added = withoutMissingRepository({ project: candidate, stats });
  await addProject(added.project);
  try {
    await saveProjectStats(added.project.id, added.stats, newBlocks(blockedUntil, context.blockedUntil));
  } catch {
    // The project is in the list, which is what counts; its missing stats are fetched on the next refresh.
  }
  return added;
}

function identityOf(input: ProjectInput): ProjectIdentity {
  switch (input.kind) {
    case "npm":
      return { name: input.name, npmPackage: input.name };
    case "github":
      return { name: input.repo.repo, github: input.repo };
    default:
      return throwUnreachable(input);
  }
}

/** A package's manifest can name a repository that no longer exists; keep the package and drop the repository. */
function withoutMissingRepository({ project, stats }: AddedProject): AddedProject {
  if (!project.github || !stats.starsFailure?.notFound) {
    return { project, stats };
  }
  const { owner, repo } = project.github;
  if (!project.npmPackage) {
    throw new Error(`No GitHub repository ${owner}/${repo}`);
  }
  const { id, name, npmPackage, addedAt } = project;
  const kept: ProjectStats = {};
  if (stats.downloads) {
    kept.downloads = stats.downloads;
  }
  if (stats.downloadsFailure) {
    kept.downloadsFailure = stats.downloadsFailure;
  }
  return { project: { id, name, npmPackage, addedAt }, stats: kept };
}

function newBlocks(before: BlockedUntil, after: BlockedUntil): BlockChanges {
  const changed: BlockChanges = {};
  for (const host of ["github", "npm"] as const) {
    if (after[host] !== before[host]) {
      changed[host] = after[host];
    }
  }
  return changed;
}
