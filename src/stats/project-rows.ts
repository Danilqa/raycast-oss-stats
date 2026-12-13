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
  title: string;
  stars?: Metric;
  downloads?: Metric;
  staleNote?: string;
  repoUrl?: string;
  npmUrl?: string;
}

const NOT_LOADED: Metric = { text: "—", tooltip: "Not loaded yet" };

export function toProjectRows(projects: Project[], store: StatsStore): ProjectRow[] {
  const keys = projects.map((project) => shortTitle(project).toLowerCase());
  return projects.map((project) => {
    const title = shortTitle(project);
    const isShared = keys.filter((key) => key === title.toLowerCase()).length > 1;
    return toProjectRow(project, isShared ? project.name : title, store.projects[project.id] ?? {});
  });
}

function shortTitle(project: Project): string {
  return project.npmPackage?.replace(/^@[^/]+\//, "") ?? project.name;
}

export function toStatsSummary(project: Project, stats: ProjectStats): string {
  const loaded: string[] = [];
  const missing: string[] = [];
  if (project.github) {
    if (stats.stars) loaded.push(`★ ${formatCount(stats.stars.count)}`);
    else missing.push("stars not loaded yet");
  }
  if (project.npmPackage) {
    if (stats.downloads) loaded.push(`↓ ${formatCount(totalDownloads(stats.downloads))}`);
    else missing.push("downloads not loaded yet");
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
    if (stats.starsFailure) staleNotes.push(staleNote("Stars", stats.starsFailure, stats.stars?.fetchedAt));
  }
  if (project.npmPackage) {
    row.npmUrl = `https://www.npmjs.com/package/${project.npmPackage}`;
    row.downloads = stats.downloads ? downloadsMetric(totalDownloads(stats.downloads)) : NOT_LOADED;
    if (stats.downloadsFailure) {
      staleNotes.push(staleNote("Downloads", stats.downloadsFailure, stats.downloads?.fetchedAt));
    }
  }
  if (staleNotes.length > 0) row.staleNote = staleNotes.join(" ");
  return row;
}

function starsMetric(count: number, source: "github" | "ungh"): Metric {
  const via = source === "ungh" ? " (via ungh.cc)" : "";
  return { text: formatCount(count), tooltip: `${formatExactCount(count, "star")} on GitHub${via}` };
}

function downloadsMetric(total: number): Metric {
  return { text: formatCount(total), tooltip: formatExactCount(total, "all-time npm download") };
}

function staleNote(metric: "Stars" | "Downloads", failure: FetchFailure, shownFrom: number | undefined): string {
  const hasFullStop = failure.message.endsWith(".");
  const reason = hasFullStop ? failure.message : `${failure.message}.`;
  if (shownFrom === undefined) return `${metric} didn't load. ${reason}`;
  return `${metric} are from ${formatTimestamp(shownFrom)}. ${reason}`;
}
