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
import { MAX_PROJECTS } from "../projects/constants";
import { moveProject, removeProject } from "../projects/storage";
import { ProjectLinkActions } from "../stats/components";
import { useProjectStats } from "../stats/hooks";
import { projectRowAccessories } from "../stats/project-row-accessories";
import type { ProjectRow } from "../stats/project-rows";
import { REFRESH_FAILED_TITLE, summarizeRefresh } from "../stats/refresh-summary";
import { removeProjectStats } from "../stats/storage";
import { getErrorMessage } from "../utils/error";
import { AddProjectPage } from "./add-project";

export function ManageProjectsPage() {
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
      const { failed, title, message } = summarizeRefresh(await refresh());
      toast.style = failed ? Toast.Style.Failure : Toast.Style.Success;
      toast.title = title;
      toast.message = message;
    } catch (refreshError) {
      toast.style = Toast.Style.Failure;
      toast.title = REFRESH_FAILED_TITLE;
      toast.message = getErrorMessage(refreshError);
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
        <AddProjectPage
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
          title={row.project.name}
          {...(row.project.github ? { subtitle: `${row.project.github.owner}/${row.project.github.repo}` } : {})}
          accessories={projectRowAccessories(row, Color.Orange)}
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
