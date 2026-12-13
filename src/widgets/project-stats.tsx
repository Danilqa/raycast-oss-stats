import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { MAX_PROJECTS } from "../projects/types";
import { ProjectLinkActions } from "../stats/project-link-actions";
import { ProjectRow } from "../stats/project-rows";
import { useProjectStats } from "../stats/use-project-stats";

export default function ProjectStats() {
  const { rows, isLoading, error, refresh } = useProjectStats({ pollIntervalMs: 60_000 });

  async function refreshStats() {
    try {
      await refresh();
    } catch (refreshError) {
      await showFailureToast(refreshError, { title: "Could not refresh stats" });
    }
  }

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Manage Projects"
            icon={Icon.List}
            onAction={() => openCommand("manage-projects", "Manage Projects")}
          />
          <Action title="Refresh Stats" icon={Icon.ArrowClockwise} onAction={refreshStats} />
          <Action title="Add Project" icon={Icon.Plus} onAction={() => openCommand("add-project", "Add Project")} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="No Projects" subtitle={error?.message ?? "Run Add Project to track one"} />
      {rows.slice(0, MAX_PROJECTS).map((row) => (
        <Widget.List.Item
          key={row.project.id}
          id={row.project.id}
          title={row.title}
          accessories={accessoriesOf(row)}
          actions={
            <ActionPanel>
              <ProjectLinkActions row={row} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}

async function openCommand(name: string, title: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: `Could not open ${title}` });
  }
}

function accessoriesOf(row: ProjectRow): Widget.Accessory[] {
  const accessories: Widget.Accessory[] = [];
  if (row.staleNote) {
    accessories.push({ icon: { source: Icon.Warning, tintColor: Color.SecondaryText }, tooltip: row.staleNote });
  }
  if (row.stars) {
    accessories.push({ icon: Icon.Star, text: row.stars.text, tooltip: row.stars.tooltip });
  }
  if (row.downloads) {
    accessories.push({ icon: Icon.Download, text: row.downloads.text, tooltip: row.downloads.tooltip });
  }
  return accessories;
}
