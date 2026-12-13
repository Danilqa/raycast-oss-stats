import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, showToast, Toast, Widget } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { MAX_PROJECTS } from "../projects/constants";
import { ProjectLinkActions } from "../stats/components";
import { useProjectStats } from "../stats/hooks";
import { projectRowAccessories } from "../stats/project-row-accessories";
import { REFRESH_FAILED_TITLE, summarizeRefresh } from "../stats/refresh-summary";

// Raycast stops a widget whose action runs past about 30 s, so the action stops waiting and lets the run carry on.
const REFRESH_ACTION_WAIT_MS = 25_000;

export function ProjectStatsPage() {
  const { rows, isLoading, error, refresh } = useProjectStats({ pollIntervalMs: 60_000 });

  async function refreshStats() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const gaveUp = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), REFRESH_ACTION_WAIT_MS);
    });
    try {
      const result = await Promise.race([refresh(), gaveUp]);
      if (result) {
        const { failed, title, message } = summarizeRefresh(result);
        await showToast({ style: failed ? Toast.Style.Failure : Toast.Style.Success, title, message });
      }
    } catch (refreshError) {
      await showFailureToast(refreshError, { title: REFRESH_FAILED_TITLE });
    } finally {
      clearTimeout(timer);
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
      {error ? (
        <Widget.EmptyState title="Couldn't Load Projects" subtitle={error.message} />
      ) : (
        <Widget.EmptyState title="No Projects" subtitle="Run Add Project to track one" />
      )}
      {rows.slice(0, MAX_PROJECTS).map((row) => (
        <Widget.List.Item
          key={row.project.id}
          id={row.project.id}
          title={row.title}
          accessories={projectRowAccessories(row, Color.SecondaryText)}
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
