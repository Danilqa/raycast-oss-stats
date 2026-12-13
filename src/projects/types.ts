export interface GitHubRepo {
  owner: string;
  repo: string;
}

export interface Project {
  id: string;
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
