import type { RefreshResult } from "./types";

export const REFRESH_FAILED_TITLE = "Couldn't refresh stats";

export interface RefreshSummary {
  isFailure: boolean;
  title: string;
  message?: string;
}

export function summarizeRefresh(result: RefreshResult): RefreshSummary {
  if (result.staleRows > 0) {
    return {
      isFailure: true,
      title: "Some stats didn't refresh",
      message: "Retrying later. Hover a warning icon to see why.",
    };
  }
  if (result.attempted === 0) {
    return { isFailure: false, title: "Already up to date", message: "You can refresh every 10 minutes." };
  }
  return { isFailure: false, title: "Stats refreshed" };
}
