import { describe, expect, it } from "vitest";
import { summarizeRefresh } from "./refresh-summary";

const SOME_STALE = {
  isFailure: true,
  title: "Some stats could not be refreshed",
  message: "They will be retried later. Hover the warning icon on a project to see why.",
};

describe("summarizeRefresh", () => {
  it("says the stats are up to date when nothing was fetched and no row is stale", () => {
    expect(summarizeRefresh({ attempted: 0, staleRows: 0 })).toEqual({
      isFailure: false,
      title: "Already up to date",
      message: "Stats refresh at most every 10 minutes",
    });
  });

  it("reports stale rows even when nothing was fetched", () => {
    expect(summarizeRefresh({ attempted: 0, staleRows: 2 })).toEqual(SOME_STALE);
  });

  it("reports stale rows after a refresh that fetched something", () => {
    expect(summarizeRefresh({ attempted: 3, staleRows: 1 })).toEqual(SOME_STALE);
  });

  it("says the stats were refreshed otherwise", () => {
    expect(summarizeRefresh({ attempted: 3, staleRows: 0 })).toEqual({ isFailure: false, title: "Stats refreshed" });
  });
});
