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
/** The fields of one metric that a refresh changed; an `undefined` value removes the field. */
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
  /** How many metric fetches the refresh started; 0 when everything was refreshed too recently. */
  attempted: number;
  /** How many rows have a stale note after it. */
  staleRows: number;
}

/** The hosts a fetch newly blocked; an `undefined` value leaves the host as it is. */
export interface BlockChanges {
  github?: number | undefined;
  npm?: number | undefined;
}

export interface StatsStore {
  projects: Record<string, ProjectStats>;
  blockedUntil: BlockedUntil;
}
