import { describe, expect, it } from "vitest";
import { parseGitHubRepository } from "../projects/repository-url";
import { fetchLatestManifest, fetchRepoPackageJson } from "../projects/requests";
import { refreshDownloads, totalDownloads } from "./downloads";
import { refreshStars } from "./stars";

const PACKAGE = "node-file-router";
const REPO = { owner: "Danilqa", repo: "node-file-router" };

// Hits the real services (about 15 requests): run once with `LIVE=1 npx vitest run src/stats/live.test.ts`.
describe.skipIf(!process.env["LIVE"])("live services", () => {
  it("sums all-time npm downloads", { timeout: 120_000 }, async () => {
    const snapshot = await refreshDownloads(PACKAGE, undefined, Date.now());

    expect(totalDownloads(snapshot)).toBeGreaterThanOrEqual(90_088);
  });

  it("reads the star count", { timeout: 30_000 }, async () => {
    const stars = await refreshStars(REPO, undefined, { now: Date.now(), blockedUntil: {} });

    expect(stars.count).toBeGreaterThanOrEqual(200);
  });

  it("finds the repository in the npm manifest", { timeout: 30_000 }, async () => {
    const manifest = await fetchLatestManifest(PACKAGE);

    expect(manifest.name).toBe(PACKAGE);
    expect(parseGitHubRepository(manifest.repository)).toEqual(REPO);
  });

  it("reads the package name from the repository's package.json", { timeout: 30_000 }, async () => {
    await expect(fetchRepoPackageJson(REPO)).resolves.toMatchObject({ name: PACKAGE });
  });
});
