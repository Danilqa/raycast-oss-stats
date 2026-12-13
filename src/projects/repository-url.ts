import type { GitHubRepo } from "./types";

const URL_PROTOCOLS = new Set(["https:", "http:", "git:", "ssh:"]);
const GITHUB_HOSTS = new Set(["github.com", "www.github.com"]);
const SCP_LIKE = /^[\w.-]+@(?:www\.)?github\.com:([^/].*)$/i;
const SSH_SCHEME = /^(?:git\+)?ssh:\/\//i;
const OWNER = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const REPO = /^[A-Za-z0-9._-]+$/;

interface PathOptions {
  exact: boolean;
}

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
  if (SCP_LIKE.test(reference)) {
    return fromScpLike(reference);
  }
  if (reference.includes("://")) {
    // Older packages write `ssh://git@github.com:owner/repo`, which URL reads as a host with a bad port.
    return fromUrl(reference.replace(/^git\+/, "")) ?? fromScpLike(reference.replace(SSH_SCHEME, ""));
  }
  return fromPath(withoutFragment(reference), { exact: true });
}

function fromScpLike(text: string): GitHubRepo | undefined {
  const path = SCP_LIKE.exec(text)?.[1];
  return path === undefined ? undefined : fromPath(withoutFragment(path), { exact: false });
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

function fromPath(path: string, { exact }: PathOptions): GitHubRepo | undefined {
  const [owner, rawRepo, ...rest] = path.split("/").filter(Boolean);
  if (owner === undefined || rawRepo === undefined || (exact && rest.length > 0)) {
    return undefined;
  }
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

export function isSameRepo(a: GitHubRepo, b: GitHubRepo): boolean {
  return a.owner.toLowerCase() === b.owner.toLowerCase() && a.repo.toLowerCase() === b.repo.toLowerCase();
}
