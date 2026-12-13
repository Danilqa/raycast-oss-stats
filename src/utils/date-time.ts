const timestamp = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function formatTimestamp(ms: number): string {
  return timestamp.format(ms);
}
