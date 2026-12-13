import { ensureOk, get, readJson, readText, unreadable } from "../utils/api";
import { isRecord } from "../utils/json";
import type { GitHubRepo } from "./types";

export async function fetchLatestManifest(
  pkg: string,
  signal?: AbortSignal,
): Promise<{ name: string; repository?: unknown }> {
  const response = await get(`https://registry.npmjs.org/${pkg}/latest`, "npm", signal);
  ensureOk(response, "npm", `No npm package named "${pkg}"`);
  const body = await readJson(response, "npm", signal);
  if (!isRecord(body) || typeof body.name !== "string") {
    throw unreadable("npm");
  }
  return { name: body.name, repository: body.repository };
}

export async function fetchRepoPackageJson(
  repo: GitHubRepo,
  signal?: AbortSignal,
): Promise<{ name?: string; private?: boolean } | undefined> {
  const url = `https://raw.githubusercontent.com/${repo.owner}/${repo.repo}/HEAD/package.json`;
  const response = await get(url, "GitHub", signal);
  if (response.status === 404) {
    return undefined;
  }
  ensureOk(response, "GitHub", `No package.json in ${repo.owner}/${repo.repo}`);
  const text = await readText(response, "GitHub", signal);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(body)) {
    return undefined;
  }
  const manifest: { name?: string; private?: boolean } = {};
  if (typeof body.name === "string") {
    manifest.name = body.name;
  }
  if (typeof body.private === "boolean") {
    manifest.private = body.private;
  }
  return manifest;
}
