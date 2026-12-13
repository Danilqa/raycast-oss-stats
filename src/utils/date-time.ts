export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;

const timestamp = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function formatTimestamp(ms: number): string {
  return timestamp.format(ms);
}
