import type { RefreshResult } from "./types";

export const REFRESH_FAILED_TITLE = "Could not refresh stats";

export interface RefreshSummary {
  isFailure: boolean;
  title: string;
  message?: string;
}

export function summarizeRefresh(result: RefreshResult): RefreshSummary {
  // Checked first: a refresh that fetched nothing because a host is blocked or just failed is not up to date.
  if (result.staleRows > 0) {
    return {
      isFailure: true,
      title: "Some stats could not be refreshed",
      message: "They will be retried later. Hover the warning icon on a project to see why.",
    };
  }
  if (result.attempted === 0) {
    return { isFailure: false, title: "Already up to date", message: "Stats refresh at most every 10 minutes" };
  }
  return { isFailure: false, title: "Stats refreshed" };
}
