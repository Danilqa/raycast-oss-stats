export const REFRESH_FAILED_TITLE = "Could not refresh stats";

export type RefreshSummary = { failed: boolean; title: string; message?: string };

/** What a finished manual refresh tells the user, shared by Manage Projects and the widget. */
export function summarizeRefresh(result: { attempted: number; staleRows: number }): RefreshSummary {
  if (result.attempted === 0) {
    return { failed: false, title: "Already up to date", message: "Stats refresh at most every 10 minutes" };
  }
  if (result.staleRows > 0) {
    return {
      failed: true,
      title: "Some stats could not be refreshed",
      message: "Hover the warning icon on a project to see why",
    };
  }
  return { failed: false, title: "Stats refreshed" };
}
