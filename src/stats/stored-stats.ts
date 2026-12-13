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
  if (!isRecord(value)) {
    return undefined;
  }
  const { projects: storedProjects, blockedUntil } = value;
  if (!isRecord(storedProjects)) {
    return undefined;
  }
  const projects: Record<string, ProjectStats> = {};
  for (const [id, stats] of Object.entries(storedProjects)) {
    if (isRecord(stats)) {
      projects[id] = parseProjectStats(stats);
    }
  }
  return { projects, blockedUntil: parseBlockedUntil(blockedUntil) };
}

function parseProjectStats(value: Record<string, unknown>): ProjectStats {
  const stats: ProjectStats = {};
  const stars = parseStars(value["stars"]);
  if (stars) {
    stats.stars = stars;
  }
  const starsFailure = parseFailure(value["starsFailure"]);
  if (starsFailure) {
    stats.starsFailure = starsFailure;
  }
  const downloads = parseDownloads(value["downloads"]);
  if (downloads) {
    stats.downloads = downloads;
  }
  const downloadsFailure = parseFailure(value["downloadsFailure"]);
  if (downloadsFailure) {
    stats.downloadsFailure = downloadsFailure;
  }
  return stats;
}

function parseStars(value: unknown): StarsSnapshot | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const { count, fetchedAt, source, etag } = value;
  if (typeof count !== "number" || typeof fetchedAt !== "number" || (source !== "github" && source !== "ungh")) {
    return undefined;
  }
  const stars: StarsSnapshot = { count, fetchedAt, source };
  if (typeof etag === "string") {
    stars.etag = etag;
  }
  return stars;
}

function parseDownloads(value: unknown): DownloadsSnapshot | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const { years: storedYears, fetchedAt } = value;
  if (typeof fetchedAt !== "number" || !isRecord(storedYears)) {
    return undefined;
  }
  const years: Record<string, YearDownloads> = {};
  for (const [year, yearDownloads] of Object.entries(storedYears)) {
    const parsed = parseYearDownloads(yearDownloads);
    if (!parsed) {
      // A total that silently leaves out a year would show too few downloads until the next refresh.
      return undefined;
    }
    years[year] = parsed;
  }
  return { years, fetchedAt };
}

function parseYearDownloads(value: unknown): YearDownloads | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const { downloads, final } = value;
  return typeof downloads === "number" && typeof final === "boolean" ? { downloads, final } : undefined;
}

function parseFailure(value: unknown): FetchFailure | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const { message, at, notFound } = value;
  if (typeof message !== "string" || typeof at !== "number") {
    return undefined;
  }
  const failure: FetchFailure = { message, at };
  if (notFound === true) {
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
