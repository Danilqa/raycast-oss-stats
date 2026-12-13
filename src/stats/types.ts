export interface YearDownloads {
  downloads: number;
  final: boolean;
}
export interface DownloadsSnapshot {
  years: Record<string, YearDownloads>;
  fetchedAt: number;
}
export interface StarsSnapshot {
  count: number;
  fetchedAt: number;
  source: "github" | "ungh";
  etag?: string;
}
export interface FetchFailure {
  message: string;
  at: number;
  notFound?: true;
}
export interface ProjectStats {
  stars?: StarsSnapshot;
  starsFailure?: FetchFailure;
  downloads?: DownloadsSnapshot;
  downloadsFailure?: FetchFailure;
}
export interface BlockedUntil {
  github?: number;
  npm?: number;
}
export interface StatsStore {
  projects: Record<string, ProjectStats>;
  blockedUntil: BlockedUntil;
}
