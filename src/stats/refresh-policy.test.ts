import { describe, expect, it } from "vitest";
import {
  isDue,
  MANUAL_REFRESH_MIN_INTERVAL_MS,
  REFRESH_INTERVAL_MS,
  REQUEST_BUDGET_MS,
  RETRY_AFTER_FAILURE_MS,
} from "./refresh-policy";

const NOW = Date.UTC(2026, 11, 13, 12, 0);
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

describe("constants", () => {
  it("match the network budget", () => {
    expect(REFRESH_INTERVAL_MS).toBe(12 * HOUR);
    expect(RETRY_AFTER_FAILURE_MS).toBe(HOUR);
    expect(MANUAL_REFRESH_MIN_INTERVAL_MS).toBe(10 * MINUTE);
    expect(REQUEST_BUDGET_MS).toBe(20_000);
  });
});

describe("isDue in auto mode", () => {
  it.each<[string, { fetchedAt?: number; failedAt?: number }, boolean]>([
    ["never fetched and never failed", {}, true],
    ["fetched exactly 12 hours ago", { fetchedAt: NOW - 12 * HOUR }, true],
    ["fetched just under 12 hours ago", { fetchedAt: NOW - 12 * HOUR + 1 }, false],
    ["fetched a minute ago", { fetchedAt: NOW - MINUTE }, false],
    ["only failed, exactly 1 hour ago", { failedAt: NOW - HOUR }, true],
    ["only failed, just under 1 hour ago", { failedAt: NOW - HOUR + 1 }, false],
    ["success then failure exactly 1 hour ago", { fetchedAt: NOW - 13 * HOUR, failedAt: NOW - HOUR }, true],
    ["success then failure just under 1 hour ago", { fetchedAt: NOW - 13 * HOUR, failedAt: NOW - HOUR + 1 }, false],
    ["success 2 hours ago then failure 1 hour ago", { fetchedAt: NOW - 2 * HOUR, failedAt: NOW - HOUR }, true],
    ["failure then success exactly 12 hours ago", { failedAt: NOW - 13 * HOUR, fetchedAt: NOW - 12 * HOUR }, true],
    [
      "failure then success just under 12 hours ago",
      { failedAt: NOW - 13 * HOUR, fetchedAt: NOW - 12 * HOUR + 1 },
      false,
    ],
    ["failure 2 hours ago then success 1 hour ago", { failedAt: NOW - 2 * HOUR, fetchedAt: NOW - HOUR }, false],
  ])("%s → %s", (_, metric, expected) => {
    expect(isDue(metric, NOW, "auto")).toBe(expected);
  });
});

describe("isDue in manual mode", () => {
  it.each<[string, { fetchedAt?: number; failedAt?: number }, boolean]>([
    ["never fetched and never failed", {}, true],
    ["fetched exactly 10 minutes ago", { fetchedAt: NOW - 10 * MINUTE }, true],
    ["fetched just under 10 minutes ago", { fetchedAt: NOW - 10 * MINUTE + 1 }, false],
    ["failed exactly 10 minutes ago", { failedAt: NOW - 10 * MINUTE }, true],
    ["failed just under 10 minutes ago", { failedAt: NOW - 10 * MINUTE + 1 }, false],
    [
      "success an hour ago then failure just under 10 minutes ago",
      { fetchedAt: NOW - HOUR, failedAt: NOW - 10 * MINUTE + 1 },
      false,
    ],
    [
      "success an hour ago then failure exactly 10 minutes ago",
      { fetchedAt: NOW - HOUR, failedAt: NOW - 10 * MINUTE },
      true,
    ],
    [
      "failure an hour ago then success just under 10 minutes ago",
      { failedAt: NOW - HOUR, fetchedAt: NOW - 10 * MINUTE + 1 },
      false,
    ],
    [
      "failure an hour ago then success exactly 10 minutes ago",
      { failedAt: NOW - HOUR, fetchedAt: NOW - 10 * MINUTE },
      true,
    ],
  ])("%s → %s", (_, metric, expected) => {
    expect(isDue(metric, NOW, "manual")).toBe(expected);
  });
});
