import { HOUR_MS, MINUTE_MS } from "../utils/date-time";
import { throwUnreachable } from "../utils/unreachable";

export const REFRESH_INTERVAL_MS = 12 * HOUR_MS;
export const RETRY_AFTER_FAILURE_MS = HOUR_MS;
export const MANUAL_REFRESH_MIN_INTERVAL_MS = 10 * MINUTE_MS;
export const WIDGET_POLL_INTERVAL_MS = MINUTE_MS;
// A widget run is killed at 30 s.
export const REQUEST_BUDGET_MS = 20_000;
// A command has no 30 s limit, and a cut-off first load keeps none of its years.
export const ADD_PROJECT_BUDGET_MS = MINUTE_MS;

export type RefreshMode = "auto" | "manual";

export interface MetricTimes {
  fetchedAt?: number | undefined;
  failedAt?: number | undefined;
  notFound?: boolean | undefined;
}

export function checkIsDue(metric: MetricTimes, now: number, mode: RefreshMode): boolean {
  const { fetchedAt, failedAt, notFound } = metric;
  if (fetchedAt === undefined && failedAt === undefined) return true;
  switch (mode) {
    case "manual": {
      const lastAttempt = Math.max(fetchedAt ?? -Infinity, failedAt ?? -Infinity);
      return now - lastAttempt >= MANUAL_REFRESH_MIN_INTERVAL_MS;
    }
    case "auto":
      if (failedAt !== undefined && (fetchedAt === undefined || failedAt > fetchedAt)) {
        // A missing package or repository is unlikely to come back soon.
        return now - failedAt >= (notFound ? REFRESH_INTERVAL_MS : RETRY_AFTER_FAILURE_MS);
      }
      return fetchedAt !== undefined && now - fetchedAt >= REFRESH_INTERVAL_MS;
    default:
      return throwUnreachable(mode);
  }
}
