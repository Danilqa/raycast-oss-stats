export type YearDownloads = { downloads: number; final: boolean };
export type DownloadsSnapshot = { years: Record<string, YearDownloads>; fetchedAt: number };
export type StarsSnapshot = { count: number; fetchedAt: number; source: "github" | "ungh"; etag?: string };
export type FetchFailure = { message: string; at: number; notFound?: true };
export type ProjectStats = {
  stars?: StarsSnapshot;
  starsFailure?: FetchFailure;
  downloads?: DownloadsSnapshot;
  downloadsFailure?: FetchFailure;
};
export type BlockedUntil = { github?: number; npm?: number };
export type StatsStore = { projects: Record<string, ProjectStats>; blockedUntil: BlockedUntil };
