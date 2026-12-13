import { useCallback, useEffect, useRef, useState } from "react";
import { loadProjects } from "../projects/storage";
import { Project } from "../projects/types";
import { readGitHubToken } from "./github-token";
import { ProjectRow, toProjectRows } from "./project-rows";
import { RefreshMode } from "./refresh-policy";
import { refreshStats } from "./refresh-stats";
import { loadStatsStore } from "./storage";

type RunResult = { attempted: number; error?: Error };
type QueuedRun = { mode: RefreshMode; result: Promise<RunResult> };

/**
 * The tracked projects as rows, refreshed through the refresh policy on mount, on `refresh` and on every poll;
 * `reload` only shows what is stored now. Shows no toast or alert itself, because a widget may only do that
 * from an action.
 */
export function useProjectStats(options: { pollIntervalMs?: number } = {}): {
  rows: ProjectRow[];
  isLoading: boolean;
  error?: Error;
  refresh: () => Promise<{ attempted: number }>;
  reload: () => void;
} {
  const { pollIntervalMs } = options;
  const [rows, setRows] = useState<ProjectRow[]>([]);
  // A widget's background run ends at its first render with isLoading false, so start loading.
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error>();
  const lifetime = useRef<AbortSignal | undefined>(undefined);
  const running = useRef<Promise<RunResult> | undefined>(undefined);
  const queued = useRef<QueuedRun | undefined>(undefined);
  const readsStarted = useRef(0);
  const latestReadShown = useRef(0);

  /** Shows the projects and stats as stored now; a read that finishes after a later one is not shown. */
  const show = useCallback(async (signal: AbortSignal): Promise<Project[]> => {
    const read = ++readsStarted.current;
    const [projects, store] = await Promise.all([loadProjects(), loadStatsStore()]);
    if (!signal.aborted && read > latestReadShown.current) {
      latestReadShown.current = read;
      setRows(toProjectRows(projects, store));
      setError(undefined);
    }
    return projects;
  }, []);

  const run = useCallback(
    async (mode: RefreshMode): Promise<RunResult> => {
      const signal = lifetime.current;
      if (!signal || signal.aborted) {
        return { attempted: 0 };
      }
      try {
        const projects = await show(signal);
        const { attempted } = await refreshStats(projects, { mode, token: readGitHubToken(), signal });
        // Read the list again: a project added, moved or removed during the run must not reappear as it was.
        await show(signal);
        return { attempted };
      } catch (caught) {
        const storageError = toError(caught);
        if (!signal.aborted) {
          setError(storageError);
        }
        return { attempted: 0, error: storageError };
      }
    },
    [show],
  );

  const start = useCallback(
    (mode: RefreshMode): Promise<RunResult> => {
      setIsLoading(true);
      const result = run(mode).finally(() => {
        running.current = undefined;
        if (!queued.current) {
          setIsLoading(false);
        }
      });
      running.current = result;
      return result;
    },
    [run],
  );

  // Runs never overlap: a request during a run waits for it, and requests that pile up meanwhile share one run.
  const schedule = useCallback(
    (mode: RefreshMode): Promise<RunResult> => {
      const waiting = queued.current;
      if (waiting) {
        if (mode === "manual") {
          waiting.mode = "manual";
        }
        return waiting.result;
      }
      const current = running.current;
      if (!current) {
        return start(mode);
      }
      const next: QueuedRun = {
        mode,
        result: current.then(() => {
          queued.current = undefined;
          return start(next.mode);
        }),
      };
      queued.current = next;
      return next.result;
    },
    [start],
  );

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller.signal;
    void schedule("auto");
    const timer = pollIntervalMs ? setInterval(() => void schedule("auto"), pollIntervalMs) : undefined;
    return () => {
      // A cancelled fetch is not recorded as a failure, so its metric stays due for the next run.
      controller.abort();
      clearInterval(timer);
    };
  }, [schedule, pollIntervalMs]);

  const refresh = useCallback(async () => {
    const { attempted, error: storageError } = await schedule("manual");
    if (storageError) {
      throw storageError;
    }
    return { attempted };
  }, [schedule]);

  // Does not wait for a run in progress: an add, move or remove shows at once, and needs no fetch.
  const reload = useCallback(() => {
    const signal = lifetime.current;
    if (!signal || signal.aborted) {
      return;
    }
    show(signal).catch((caught: unknown) => {
      if (!signal.aborted) {
        setError(toError(caught));
      }
    });
  }, [show]);

  return { rows, isLoading, error, refresh, reload };
}

function toError(caught: unknown): Error {
  return caught instanceof Error ? caught : new Error(String(caught));
}
