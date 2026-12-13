import { describe, expect, it } from "vitest";
import { summarizeRefresh } from "./refresh-summary";

describe("summarizeRefresh", () => {
  it("says the stats are up to date when nothing was fetched", () => {
    expect(summarizeRefresh({ attempted: 0, staleRows: 2 })).toEqual({
      failed: false,
      title: "Already up to date",
      message: "Stats refresh at most every 10 minutes",
    });
  });

  it("points to the warning icons when some rows are stale", () => {
    expect(summarizeRefresh({ attempted: 3, staleRows: 1 })).toEqual({
      failed: true,
      title: "Some stats could not be refreshed",
      message: "Hover the warning icon on a project to see why",
    });
  });

  it("says the stats were refreshed otherwise", () => {
    expect(summarizeRefresh({ attempted: 3, staleRows: 0 })).toEqual({ failed: false, title: "Stats refreshed" });
  });
});
