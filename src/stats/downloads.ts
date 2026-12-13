import { fetchDownloads } from "./requests";
import type { DownloadsSnapshot, YearDownloads } from "./types";

/** The first day npm has download counts for; earlier ranges answer 400. */
export const NPM_STATS_START = "2015-01-10";

const FIRST_YEAR = 2015;

export function totalDownloads(snapshot: DownloadsSnapshot): number {
  return Object.values(snapshot.years).reduce((sum, year) => sum + year.downloads, 0);
}

/**
 * Sums one request per calendar year, because npm silently clamps ranges longer than 18 months.
 * Years that are final are kept; every other year, and any missing one, is fetched again in order.
 */
export async function refreshDownloads(
  pkg: string,
  previous: DownloadsSnapshot | undefined,
  now: number,
  fetchRange: typeof fetchDownloads = fetchDownloads,
  signal?: AbortSignal,
): Promise<DownloadsSnapshot> {
  const years: Record<string, YearDownloads> = { ...previous?.years };
  const currentYear = new Date(now).getUTCFullYear();
  for (let year = FIRST_YEAR; year <= currentYear; year++) {
    if (years[year]?.final) {
      continue;
    }
    const start = year === FIRST_YEAR ? NPM_STATS_START : `${year}-01-01`;
    const downloads = await fetchRange(pkg, start, `${year}-12-31`, signal);
    years[year] = { downloads, final: isFinal(year, now) };
  }
  return { years, fetchedAt: now };
}

// The last days of a year keep filling in for a while, so a year is settled only once fetched from 8 January on.
function isFinal(year: number, fetchedAt: number): boolean {
  return fetchedAt >= Date.UTC(year + 1, 0, 8);
}
