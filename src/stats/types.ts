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
// An undefined field removes it.
export interface StatsChanges {
  stars?: StarsSnapshot | undefined;
  starsFailure?: FetchFailure | undefined;
  downloads?: DownloadsSnapshot | undefined;
  downloadsFailure?: FetchFailure | undefined;
}

export interface BlockedUntil {
  github?: number;
  npm?: number;
}
export interface RefreshResult {
  attempted: number;
  staleRows: number;
}

// An undefined host is left as it is.
export interface BlockChanges {
  github?: number | undefined;
  npm?: number | undefined;
}

export interface StatsStore {
  projects: Record<string, ProjectStats>;
  blockedUntil: BlockedUntil;
}
