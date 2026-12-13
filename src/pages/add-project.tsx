import { Action, ActionPanel, Form, showToast, Toast } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { readGitHubToken } from "../preferences";
import type { ProjectInput } from "../projects/project-input";
import { parseProjectInput } from "../projects/project-input";
import type { Project } from "../projects/types";
import { addTrackedProject } from "../stats/add-tracked-project";
import { toStatsSummary } from "../stats/project-rows";
import { getErrorMessage } from "../utils/error";

const INVALID_INPUT = "Enter an npm package name, a GitHub URL or owner/repo";
const ACCEPTED_FORMS = [
  "Enter one of:",
  "• An npm package name: node-file-router",
  "• A GitHub URL: https://github.com/Danilqa/node-file-router",
  "• A GitHub owner/repo: Danilqa/node-file-router",
].join("\n");

interface AddProjectPageProps {
  onAdded?: (project: Project) => void;
}

export function AddProjectPage({ onAdded }: AddProjectPageProps) {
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
    await add(input, signal, toast).finally(() => {
      adding.current = false;
      setIsAdding(false);
    });
  }

  async function add(input: ProjectInput, signal: AbortSignal, toast: Toast) {
    try {
      const added = await addTrackedProject(input, { token: readGitHubToken(), signal });
      if (!added) {
        await toast.hide();
        return;
      }
      toast.style = Toast.Style.Success;
      toast.title = `Added ${added.project.name}`;
      toast.message = toStatsSummary(added.project, added.stats);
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
      toast.message = getErrorMessage(error);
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
        {...(inputError === undefined ? {} : { error: inputError })}
        onChange={(value) => {
          setText(value);
          setInputError(undefined);
        }}
      />
      <Form.Description text={ACCEPTED_FORMS} />
    </Form>
  );
}
