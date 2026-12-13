import { describe, expect, it } from "vitest";
import { HOUR_MS, MINUTE_MS } from "../utils/date-time";
import type { MetricTimes } from "./refresh-policy";
import {
  ADD_PROJECT_BUDGET_MS,
  checkIsDue,
  MANUAL_REFRESH_MIN_INTERVAL_MS,
  REFRESH_INTERVAL_MS,
  REQUEST_BUDGET_MS,
  RETRY_AFTER_FAILURE_MS,
} from "./refresh-policy";

const NOW = Date.UTC(2026, 11, 13, 12, 0);

describe("constants", () => {
  it("match the network budget", () => {
    expect(REFRESH_INTERVAL_MS).toBe(12 * HOUR_MS);
    expect(RETRY_AFTER_FAILURE_MS).toBe(HOUR_MS);
    expect(MANUAL_REFRESH_MIN_INTERVAL_MS).toBe(10 * MINUTE_MS);
    expect(REQUEST_BUDGET_MS).toBe(20_000);
    expect(ADD_PROJECT_BUDGET_MS).toBe(60_000);
  });
});

describe("checkIsDue in auto mode", () => {
  it.each<[string, MetricTimes, boolean]>([
    ["never fetched and never failed", {}, true],
    ["fetched exactly 12 hours ago", { fetchedAt: NOW - 12 * HOUR_MS }, true],
    ["fetched just under 12 hours ago", { fetchedAt: NOW - 12 * HOUR_MS + 1 }, false],
    ["fetched a minute ago", { fetchedAt: NOW - MINUTE_MS }, false],
    ["only failed, exactly 1 hour ago", { failedAt: NOW - HOUR_MS }, true],
    ["only failed, just under 1 hour ago", { failedAt: NOW - HOUR_MS + 1 }, false],
    ["success then failure exactly 1 hour ago", { fetchedAt: NOW - 13 * HOUR_MS, failedAt: NOW - HOUR_MS }, true],
    [
      "success then failure just under 1 hour ago",
      { fetchedAt: NOW - 13 * HOUR_MS, failedAt: NOW - HOUR_MS + 1 },
      false,
    ],
    ["success 2 hours ago then failure 1 hour ago", { fetchedAt: NOW - 2 * HOUR_MS, failedAt: NOW - HOUR_MS }, true],
    [
      "failure then success exactly 12 hours ago",
      { failedAt: NOW - 13 * HOUR_MS, fetchedAt: NOW - 12 * HOUR_MS },
      true,
    ],
    [
      "failure then success just under 12 hours ago",
      { failedAt: NOW - 13 * HOUR_MS, fetchedAt: NOW - 12 * HOUR_MS + 1 },
      false,
    ],
    ["failure 2 hours ago then success 1 hour ago", { failedAt: NOW - 2 * HOUR_MS, fetchedAt: NOW - HOUR_MS }, false],
  ])("%s → %s", (_, metric, expected) => {
    expect(checkIsDue(metric, NOW, "auto")).toBe(expected);
  });

  it.each<[string, MetricTimes, boolean]>([
    ["only not found, exactly 12 hours ago", { failedAt: NOW - 12 * HOUR_MS, notFound: true }, true],
    ["only not found, just under 12 hours ago", { failedAt: NOW - 12 * HOUR_MS + 1, notFound: true }, false],
    ["only not found, 1 hour ago", { failedAt: NOW - HOUR_MS, notFound: true }, false],
    [
      "success then not found exactly 12 hours ago",
      { fetchedAt: NOW - 20 * HOUR_MS, failedAt: NOW - 12 * HOUR_MS, notFound: true },
      true,
    ],
    [
      "success then not found just under 12 hours ago",
      { fetchedAt: NOW - 20 * HOUR_MS, failedAt: NOW - 12 * HOUR_MS + 1, notFound: true },
      false,
    ],
    [
      "not found then success just under 12 hours ago",
      { failedAt: NOW - 20 * HOUR_MS, fetchedAt: NOW - 12 * HOUR_MS + 1, notFound: true },
      false,
    ],
    ["other failure 1 hour ago", { failedAt: NOW - HOUR_MS, notFound: false }, true],
  ])("%s → %s", (_, metric, expected) => {
    expect(checkIsDue(metric, NOW, "auto")).toBe(expected);
  });
});

describe("checkIsDue in manual mode", () => {
  it.each<[string, MetricTimes, boolean]>([
    ["never fetched and never failed", {}, true],
    ["fetched exactly 10 minutes ago", { fetchedAt: NOW - 10 * MINUTE_MS }, true],
    ["fetched just under 10 minutes ago", { fetchedAt: NOW - 10 * MINUTE_MS + 1 }, false],
    ["failed exactly 10 minutes ago", { failedAt: NOW - 10 * MINUTE_MS }, true],
    ["failed just under 10 minutes ago", { failedAt: NOW - 10 * MINUTE_MS + 1 }, false],
    [
      "success an hour ago then failure just under 10 minutes ago",
      { fetchedAt: NOW - HOUR_MS, failedAt: NOW - 10 * MINUTE_MS + 1 },
      false,
    ],
    [
      "success an hour ago then failure exactly 10 minutes ago",
      { fetchedAt: NOW - HOUR_MS, failedAt: NOW - 10 * MINUTE_MS },
      true,
    ],
    [
      "failure an hour ago then success just under 10 minutes ago",
      { failedAt: NOW - HOUR_MS, fetchedAt: NOW - 10 * MINUTE_MS + 1 },
      false,
    ],
    [
      "failure an hour ago then success exactly 10 minutes ago",
      { failedAt: NOW - HOUR_MS, fetchedAt: NOW - 10 * MINUTE_MS },
      true,
    ],
    ["not found exactly 10 minutes ago", { failedAt: NOW - 10 * MINUTE_MS, notFound: true }, true],
    ["not found just under 10 minutes ago", { failedAt: NOW - 10 * MINUTE_MS + 1, notFound: true }, false],
  ])("%s → %s", (_, metric, expected) => {
    expect(checkIsDue(metric, NOW, "manual")).toBe(expected);
  });
});
