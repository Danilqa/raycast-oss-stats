import type { RefreshResult } from "./types";

export const REFRESH_FAILED_TITLE = "Could not refresh stats";

export interface RefreshSummary {
  failed: boolean;
  title: string;
  message?: string;
}

/** What a finished manual refresh tells the user, shared by Manage Projects and the widget. */
export function summarizeRefresh(result: RefreshResult): RefreshSummary {
  // Checked first: a refresh that fetched nothing because a host is blocked or just failed is not up to date.
  if (result.staleRows > 0) {
    return {
      failed: true,
      title: "Some stats could not be refreshed",
      message: "They will be retried later. Hover the warning icon on a project to see why.",
    };
  }
  if (result.attempted === 0) {
    return { failed: false, title: "Already up to date", message: "Stats refresh at most every 10 minutes" };
  }
  return { failed: false, title: "Stats refreshed" };
}
