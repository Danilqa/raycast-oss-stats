import { GitHubRepo } from "./types";

const URL_PROTOCOLS = new Set(["https:", "http:", "git:", "ssh:"]);
const GITHUB_HOSTS = new Set(["github.com", "www.github.com"]);
const SCP_LIKE = /^[\w.-]+@(?:www\.)?github\.com:([^/].*)$/i;
const OWNER = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const REPO = /^[A-Za-z0-9._-]+$/;

/** Reads an npm `repository` field (a string, or an object with `url`) when it points at github.com. */
export function parseGitHubRepository(repository: unknown): GitHubRepo | undefined {
  if (typeof repository === "string") {
    return parseGitHubReference(repository);
  }
  if (typeof repository === "object" && repository !== null && "url" in repository) {
    return typeof repository.url === "string" ? parseGitHubReference(repository.url) : undefined;
  }
  return undefined;
}

function parseGitHubReference(reference: string): GitHubRepo | undefined {
  if (reference.startsWith("github:")) {
    return fromPath(withoutFragment(reference.slice("github:".length)), { exact: true });
  }
  const scpLike = SCP_LIKE.exec(reference);
  if (scpLike) {
    return fromPath(withoutFragment(scpLike[1]), { exact: false });
  }
  if (reference.includes("://")) {
    return fromUrl(reference.replace(/^git\+/, ""));
  }
  return fromPath(withoutFragment(reference), { exact: true });
}

function fromUrl(text: string): GitHubRepo | undefined {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return undefined;
  }
  if (!URL_PROTOCOLS.has(url.protocol) || !GITHUB_HOSTS.has(url.hostname)) {
    return undefined;
  }
  return fromPath(url.pathname, { exact: false });
}

function fromPath(path: string, { exact }: { exact: boolean }): GitHubRepo | undefined {
  const segments = path.split("/").filter(Boolean);
  if (segments.length < 2 || (exact && segments.length > 2)) {
    return undefined;
  }
  const [owner, rawRepo] = segments;
  const repo = rawRepo.replace(/\.git$/, "");
  if (!OWNER.test(owner) || !REPO.test(repo) || repo === "." || repo === "..") {
    return undefined;
  }
  return { owner, repo };
}

function withoutFragment(text: string): string {
  const hashIndex = text.indexOf("#");
  return hashIndex === -1 ? text : text.slice(0, hashIndex);
}
