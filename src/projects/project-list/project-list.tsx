import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect } from "react";
import { ProjectLinkActions } from "../../stats/project-link-actions";
import { ProjectRow } from "../../stats/project-rows";
import { removeProjectStats } from "../../stats/storage";
import { useProjectStats } from "../../stats/use-project-stats";
import { AddProjectForm } from "../add-project-form";
import { moveProject, removeProject } from "../storage";
import { MAX_PROJECTS } from "../types";

export function ProjectList() {
  const { rows, isLoading, error, refresh, reload } = useProjectStats();
  const { pop } = useNavigation();

  useEffect(() => {
    if (error) {
      void showFailureToast(error, { title: "Could not read your projects" });
    }
  }, [error]);

  async function refreshAll() {
    const toast = await showToast({ style: Toast.Style.Animated, title: "Refreshing stats…" });
    try {
      const { attempted, staleRows } = await refresh();
      if (attempted === 0) {
        toast.style = Toast.Style.Success;
        toast.title = "Already up to date";
        toast.message = "Stats refresh at most every 10 minutes";
      } else if (staleRows > 0) {
        toast.style = Toast.Style.Failure;
        toast.title = "Some stats could not be refreshed";
        toast.message = "Hover the warning icon on a project to see why";
      } else {
        toast.style = Toast.Style.Success;
        toast.title = "Stats refreshed";
      }
    } catch (refreshError) {
      toast.style = Toast.Style.Failure;
      toast.title = "Could not refresh stats";
      toast.message = refreshError instanceof Error ? refreshError.message : String(refreshError);
    }
  }

  async function move(row: ProjectRow, direction: "up" | "down") {
    try {
      await moveProject(row.project.id, direction);
      reload();
    } catch (moveError) {
      await showFailureToast(moveError, { title: `Could not move ${row.project.name}` });
    }
  }

  async function remove(row: ProjectRow) {
    const confirmed = await confirmAlert({
      title: `Remove ${row.project.name}?`,
      message: "Its stats are deleted too.",
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
    try {
      await removeProject(row.project.id);
    } catch (removeError) {
      await showFailureToast(removeError, { title: `Could not remove ${row.project.name}` });
      return;
    }
    try {
      await removeProjectStats(row.project.id);
    } catch {
      // The project is gone from the list, which is what counts; a leftover stats entry is pruned
      // on the next refresh write.
    }
    reload();
    await showToast({ style: Toast.Style.Success, title: `Removed ${row.project.name}` });
  }

  const addProjectAction = (
    <Action.Push
      title="Add Project"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={
        <AddProjectForm
          onAdded={() => {
            pop();
            reload();
          }}
        />
      }
    />
  );

  return (
    <List isLoading={isLoading} navigationTitle={`Manage Projects (${rows.length} of ${MAX_PROJECTS})`}>
      {!isLoading && (
        <List.EmptyView
          icon={Icon.Star}
          title="No Projects Yet"
          description="Add an npm package or a GitHub repository to track its stars and downloads."
          actions={<ActionPanel>{addProjectAction}</ActionPanel>}
        />
      )}
      {rows.map((row, index) => (
        <List.Item
          key={row.project.id}
          id={row.project.id}
          title={row.title}
          subtitle={row.project.github ? `${row.project.github.owner}/${row.project.github.repo}` : undefined}
          accessories={accessoriesOf(row)}
          actions={
            <ActionPanel>
              <ProjectLinkActions row={row} />
              <Action
                title="Refresh Stats"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={refreshAll}
              />
              {addProjectAction}
              {index > 0 && (
                <Action
                  // The rule reads "Up" as a preposition; here it pairs with "Move Down".
                  // eslint-disable-next-line @raycast/prefer-title-case
                  title="Move Up"
                  icon={Icon.ArrowUp}
                  shortcut={{ modifiers: ["cmd", "opt"], key: "arrowUp" }}
                  onAction={() => move(row, "up")}
                />
              )}
              {index < rows.length - 1 && (
                <Action
                  title="Move Down"
                  icon={Icon.ArrowDown}
                  shortcut={{ modifiers: ["cmd", "opt"], key: "arrowDown" }}
                  onAction={() => move(row, "down")}
                />
              )}
              <Action
                title="Remove Project"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["ctrl"], key: "x" }}
                onAction={() => remove(row)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

function accessoriesOf(row: ProjectRow): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  if (row.staleNote) {
    accessories.push({ icon: { source: Icon.Warning, tintColor: Color.Orange }, tooltip: row.staleNote });
  }
  if (row.stars) {
    accessories.push({ icon: Icon.Star, text: row.stars.text, tooltip: row.stars.tooltip });
  }
  if (row.downloads) {
    accessories.push({ icon: Icon.Download, text: row.downloads.text, tooltip: row.downloads.tooltip });
  }
  return accessories;
}
