import { Action } from "@raycast/api";
import type { ProjectRow } from "../../project-rows";

interface ProjectLinkActionsProps {
  row: ProjectRow;
}

export function ProjectLinkActions({ row }: ProjectLinkActionsProps) {
  const { repoUrl, npmUrl, project } = row;
  return (
    <>
      {repoUrl && <Action.OpenInBrowser title="Open on GitHub" url={repoUrl} />}
      {npmUrl && <Action.OpenInBrowser title="Open on npm" url={npmUrl} />}
      {project.npmPackage && (
        <Action.CopyToClipboard title="Copy Install Command" content={`npm install ${project.npmPackage}`} />
      )}
    </>
  );
}
