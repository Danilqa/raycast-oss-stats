export interface GitHubRepo {
  owner: string;
  repo: string;
}

export interface Project {
  /** "npm:<package>" when the project has an npm package, else "github:<owner>/<repo>"; lower-cased. */
  id: string;
  /** Shown in the UI: the npm package name, else the repository name. */
  name: string;
  npmPackage?: string;
  github?: GitHubRepo;
  addedAt: number;
}

export interface ProjectSources {
  npmPackage?: string | undefined;
  github?: GitHubRepo | undefined;
}

export interface PackageManifest {
  name: string;
  repository?: unknown;
}

export interface RepoPackageJson {
  name?: string;
  private?: boolean;
}
