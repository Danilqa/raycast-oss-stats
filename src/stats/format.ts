const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const exact = new Intl.NumberFormat("en-US");
const timestamp = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function formatCount(count: number): string {
  return compact.format(count);
}

/** `noun` is singular: 1 star, 207 stars. */
export function formatExactCount(count: number, noun: string): string {
  return `${exact.format(count)} ${count === 1 ? noun : `${noun}s`}`;
}

export function formatTimestamp(ms: number): string {
  return timestamp.format(ms);
}
