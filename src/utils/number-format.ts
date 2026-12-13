const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const exact = new Intl.NumberFormat("en-US");

export function formatCount(count: number): string {
  return compact.format(count);
}

/** `noun` is singular: 1 star, 207 stars. */
export function formatExactCount(count: number, noun: string): string {
  return `${exact.format(count)} ${count === 1 ? noun : `${noun}s`}`;
}
