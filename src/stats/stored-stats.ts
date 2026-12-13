import { isRecord } from "../utils/json";
import type {
  BlockedUntil,
  DownloadsSnapshot,
  FetchFailure,
  ProjectStats,
  StarsSnapshot,
  StatsStore,
  YearDownloads,
} from "./types";

export function parseStatsStore(value: unknown): StatsStore | undefined {
  if (!isRecord(value) || !isRecord(value.projects)) {
    return undefined;
  }
  const projects: Record<string, ProjectStats> = {};
  for (const [id, stats] of Object.entries(value.projects)) {
    if (isRecord(stats)) {
      projects[id] = parseProjectStats(stats);
    }
  }
  return { projects, blockedUntil: parseBlockedUntil(value.blockedUntil) };
}

function parseProjectStats(value: Record<string, unknown>): ProjectStats {
  const stats: ProjectStats = {};
  const stars = parseStars(value.stars);
  if (stars) {
    stats.stars = stars;
  }
  const starsFailure = parseFailure(value.starsFailure);
  if (starsFailure) {
    stats.starsFailure = starsFailure;
  }
  const downloads = parseDownloads(value.downloads);
  if (downloads) {
    stats.downloads = downloads;
  }
  const downloadsFailure = parseFailure(value.downloadsFailure);
  if (downloadsFailure) {
    stats.downloadsFailure = downloadsFailure;
  }
  return stats;
}

function parseStars(value: unknown): StarsSnapshot | undefined {
  if (
    !isRecord(value) ||
    typeof value.count !== "number" ||
    typeof value.fetchedAt !== "number" ||
    (value.source !== "github" && value.source !== "ungh")
  ) {
    return undefined;
  }
  const stars: StarsSnapshot = { count: value.count, fetchedAt: value.fetchedAt, source: value.source };
  if (typeof value.etag === "string") {
    stars.etag = value.etag;
  }
  return stars;
}

function parseDownloads(value: unknown): DownloadsSnapshot | undefined {
  if (!isRecord(value) || typeof value.fetchedAt !== "number" || !isRecord(value.years)) {
    return undefined;
  }
  const years: Record<string, YearDownloads> = {};
  for (const [year, downloads] of Object.entries(value.years)) {
    if (!isRecord(downloads) || typeof downloads.downloads !== "number" || typeof downloads.final !== "boolean") {
      // A total that silently leaves out a year would show too few downloads until the next refresh.
      return undefined;
    }
    years[year] = { downloads: downloads.downloads, final: downloads.final };
  }
  return { years, fetchedAt: value.fetchedAt };
}

function parseFailure(value: unknown): FetchFailure | undefined {
  if (!isRecord(value) || typeof value.message !== "string" || typeof value.at !== "number") {
    return undefined;
  }
  const failure: FetchFailure = { message: value.message, at: value.at };
  if (value.notFound === true) {
    failure.notFound = true;
  }
  return failure;
}

function parseBlockedUntil(value: unknown): BlockedUntil {
  const blockedUntil: BlockedUntil = {};
  if (!isRecord(value)) {
    return blockedUntil;
  }
  for (const host of ["github", "npm"] as const) {
    const until = value[host];
    if (typeof until === "number") {
      blockedUntil[host] = until;
    }
  }
  return blockedUntil;
}
