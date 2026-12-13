import { Action } from "@raycast/api";
import type { ProjectRow } from "../../project-rows";

/** The open and copy actions of a project, in the order Manage Projects and the widget show them. */
interface ProjectLinkActionsProps {
  row: ProjectRow;
}

export function ProjectLinkActions({ row }: ProjectLinkActionsProps) {
  const { repoUrl, npmUrl, project } = row;
  return (
    <>
      {repoUrl && <Action.OpenInBrowser title="Open Repository" url={repoUrl} />}
      {npmUrl && <Action.OpenInBrowser title="Open npm Page" url={npmUrl} />}
      {project.npmPackage && (
        <Action.CopyToClipboard title="Copy Install Command" content={`npm install ${project.npmPackage}`} />
      )}
    </>
  );
}
