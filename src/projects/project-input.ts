import { parseGitHubRepository } from "./repository-url";
import type { GitHubRepo } from "./types";

interface NpmInput {
  kind: "npm";
  name: string;
}

interface GitHubInput {
  kind: "github";
  repo: GitHubRepo;
}

export type ProjectInput = NpmInput | GitHubInput;

const NPM_HOSTS = new Set(["npmjs.com", "www.npmjs.com"]);
const NPM_PAGE_PATH = /^\/package\/((?:@[^/]+\/)?[^/]+)(?:\/v\/[^/]+)?\/?$/;
const MAX_NPM_NAME_LENGTH = 214;
// Case-insensitive because legacy packages such as JSONStream predate npm's lower-case rule.
const NPM_NAME = /^(?:@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i;

export function parseProjectInput(text: string): ProjectInput | undefined {
  const input = text.trim();
  if (input === "") {
    return undefined;
  }
  const npmPageName = parseNpmPageUrl(input);
  if (npmPageName !== undefined) {
    return asNpm(npmPageName);
  }
  const repo = parseGitHubRepository(input);
  if (repo) {
    return { kind: "github", repo };
  }
  return asNpm(input);
}

function parseNpmPageUrl(text: string): string | undefined {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return undefined;
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || !NPM_HOSTS.has(url.hostname)) {
    return undefined;
  }
  return NPM_PAGE_PATH.exec(url.pathname)?.[1];
}

function asNpm(name: string): ProjectInput | undefined {
  return name.length <= MAX_NPM_NAME_LENGTH && NPM_NAME.test(name) ? { kind: "npm", name } : undefined;
}
