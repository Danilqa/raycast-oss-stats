import type { Project } from "../projects/types";
import { formatTimestamp } from "../utils/date-time";
import { formatCount, formatExactCount } from "../utils/number-format";
import { totalDownloads } from "./downloads";
import type { FetchFailure, ProjectStats, StatsStore } from "./types";

interface Metric {
  text: string;
  tooltip: string;
}
export interface ProjectRow {
  project: Project;
  /**
   * The widget's title: the package name without its scope, else the project name; the full project name
   * when another row would get the same short title. Manage Projects shows `project.name` instead.
   */
  title: string;
  stars?: Metric;
  downloads?: Metric;
  /** Set when the latest attempt for a shown metric failed: what failed, why, and when the shown numbers are from. */
  staleNote?: string;
  repoUrl?: string;
  npmUrl?: string;
}

const NOT_LOADED: Metric = { text: "—", tooltip: "Not loaded yet" };

export function toProjectRows(projects: Project[], store: StatsStore): ProjectRow[] {
  const shortTitles = projects.map(shortTitle);
  const keys = shortTitles.map((title) => title.toLowerCase());
  return projects.map((project, index) => {
    const shared = keys.filter((key) => key === keys[index]).length > 1;
    return toProjectRow(project, shared ? project.name : shortTitles[index], store.projects[project.id] ?? {});
  });
}

function shortTitle(project: Project): string {
  return project.npmPackage?.replace(/^@[^/]+\//, "") ?? project.name;
}

/**
 * The project's metrics in the row format, the loaded ones first and then each one not loaded,
 * such as `★ 207 · downloads not loaded yet`.
 */
export function toStatsSummary(project: Project, stats: ProjectStats): string {
  const loaded: string[] = [];
  const missing: string[] = [];
  if (project.github) {
    if (stats.stars) {
      loaded.push(`★ ${formatCount(stats.stars.count)}`);
    } else {
      missing.push("stars not loaded yet");
    }
  }
  if (project.npmPackage) {
    if (stats.downloads) {
      loaded.push(`↓ ${formatCount(totalDownloads(stats.downloads))}`);
    } else {
      missing.push("downloads not loaded yet");
    }
  }
  return [...loaded, ...missing].join(" · ");
}

function toProjectRow(project: Project, title: string, stats: ProjectStats): ProjectRow {
  const row: ProjectRow = { project, title };
  const staleNotes: string[] = [];
  if (project.github) {
    const { owner, repo } = project.github;
    row.repoUrl = `https://github.com/${owner}/${repo}`;
    row.stars = stats.stars ? starsMetric(stats.stars.count, stats.stars.source) : NOT_LOADED;
    if (stats.starsFailure) {
      staleNotes.push(staleNote("stars", stats.starsFailure, stats.stars?.fetchedAt));
    }
  }
  if (project.npmPackage) {
    row.npmUrl = `https://www.npmjs.com/package/${project.npmPackage}`;
    row.downloads = stats.downloads ? downloadsMetric(totalDownloads(stats.downloads)) : NOT_LOADED;
    if (stats.downloadsFailure) {
      staleNotes.push(staleNote("downloads", stats.downloadsFailure, stats.downloads?.fetchedAt));
    }
  }
  if (staleNotes.length > 0) {
    row.staleNote = staleNotes.join(" ");
  }
  return row;
}

function starsMetric(count: number, source: "github" | "ungh"): Metric {
  const via = source === "ungh" ? " (via ungh.cc)" : "";
  return { text: formatCount(count), tooltip: `${formatExactCount(count, "star")} on GitHub${via}` };
}

function downloadsMetric(total: number): Metric {
  return { text: formatCount(total), tooltip: `${formatExactCount(total, "download")} on npm, all time` };
}

function staleNote(metric: "stars" | "downloads", failure: FetchFailure, shownFrom: number | undefined): string {
  if (shownFrom === undefined) {
    return `Couldn't load ${metric} (${failure.message}).`;
  }
  return `Couldn't refresh ${metric} (${failure.message}). Showing ${metric} from ${formatTimestamp(shownFrom)}.`;
}
