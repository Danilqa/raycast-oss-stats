import { Action, ActionPanel, Form, showToast, Toast } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { readGitHubToken } from "../../stats/github-token";
import { toStatsSummary } from "../../stats/project-rows";
import { REQUEST_BUDGET_MS } from "../../stats/refresh-policy";
import { RefreshContext, refreshProjectStats } from "../../stats/refresh-stats";
import { loadStatsStore, saveProjectStats } from "../../stats/storage";
import { BlockedUntil, ProjectStats } from "../../stats/types";
import { parseProjectInput, ProjectInput } from "../project-input";
import { resolveProject } from "../resolve-project";
import { addProject } from "../storage";
import { Project } from "../types";

const INVALID_INPUT = "Enter an npm package name, a GitHub URL or owner/repo";
const ACCEPTED_FORMS = [
  "Enter one of:",
  "• An npm package name: node-file-router",
  "• A GitHub URL: https://github.com/Danilqa/node-file-router",
  "• A GitHub owner/repo: Danilqa/node-file-router",
].join("\n");

type Added = { project: Project; stats: ProjectStats };

export function AddProjectForm({ onAdded }: { onAdded?: (project: Project) => void }) {
  const [text, setText] = useState("");
  const [inputError, setInputError] = useState<string>();
  const [isAdding, setIsAdding] = useState(false);
  const adding = useRef(false);
  const lifetime = useRef<AbortSignal | undefined>(undefined);

  useEffect(() => {
    // Leaving the form cancels the lookup, so a form pushed from Manage Projects cannot pop that list later.
    const controller = new AbortController();
    lifetime.current = controller.signal;
    return () => controller.abort();
  }, []);

  async function submit() {
    const signal = lifetime.current;
    if (adding.current || !signal) {
      return;
    }
    const input = parseProjectInput(text);
    if (!input) {
      setInputError(INVALID_INPUT);
      return;
    }
    adding.current = true;
    setIsAdding(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Looking up project…" });
    try {
      const added = await lookUpAndAdd(input, signal);
      if (!added) {
        await toast.hide();
        return;
      }
      toast.style = Toast.Style.Success;
      toast.title = `Added ${added.project.name}`;
      toast.message = toStatsSummary(added.stats) || undefined;
      if (signal.aborted) {
        return;
      }
      if (onAdded) {
        onAdded(added.project);
      } else {
        setText("");
      }
    } catch (error) {
      if (signal.aborted) {
        await toast.hide();
        return;
      }
      toast.style = Toast.Style.Failure;
      toast.title = "Could not add project";
      toast.message = error instanceof Error ? error.message : String(error);
    } finally {
      adding.current = false;
      setIsAdding(false);
    }
  }

  return (
    <Form
      isLoading={isAdding}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Project" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="project"
        title="Project"
        placeholder="npm package, GitHub URL or owner/repo"
        value={text}
        error={inputError}
        onChange={(value) => {
          setText(value);
          setInputError(undefined);
        }}
      />
      <Form.Description text={ACCEPTED_FORMS} />
    </Form>
  );
}

/** Resolves the project, fetches its stats once and stores both; undefined when the form was left meanwhile. */
async function lookUpAndAdd(input: ProjectInput, signal: AbortSignal): Promise<Added | undefined> {
  const candidate = await resolveProject(input, signal);
  const { blockedUntil } = await loadStatsStore();
  const now = Date.now();
  const context: RefreshContext = {
    now,
    mode: "manual",
    token: readGitHubToken(),
    blockedUntil: { ...blockedUntil },
    deadline: now + REQUEST_BUDGET_MS,
  };
  const stats = await refreshProjectStats(candidate, undefined, context, signal);
  if (signal.aborted) {
    return undefined;
  }
  const added = withoutMissingRepository({ project: candidate, stats });
  await addProject(added.project);
  await saveProjectStats(added.project.id, added.stats, newBlocks(blockedUntil, context.blockedUntil));
  return added;
}

/** A package's manifest can name a repository that no longer exists; keep the package and drop the repository. */
function withoutMissingRepository({ project, stats }: Added): Added {
  if (!project.github || !stats.starsFailure?.notFound) {
    return { project, stats };
  }
  const { owner, repo } = project.github;
  if (!project.npmPackage) {
    throw new Error(`No GitHub repository ${owner}/${repo}`);
  }
  const { id, name, npmPackage, addedAt } = project;
  const { downloads, downloadsFailure } = stats;
  return { project: { id, name, npmPackage, addedAt }, stats: { downloads, downloadsFailure } };
}

function newBlocks(before: BlockedUntil, after: BlockedUntil): BlockedUntil {
  const changed: BlockedUntil = {};
  for (const host of ["github", "npm"] as const) {
    if (after[host] !== before[host]) {
      changed[host] = after[host];
    }
  }
  return changed;
}
