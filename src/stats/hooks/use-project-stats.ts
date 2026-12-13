import { useCallback, useEffect, useRef, useState } from "react";
import { readGitHubToken } from "../../preferences";
import { loadProjects } from "../../projects/storage";
import type { Project } from "../../projects/types";
import { toError } from "../../utils/error";
import type { ProjectRow } from "../project-rows";
import { toProjectRows } from "../project-rows";
import type { RefreshMode } from "../refresh-policy";
import { refreshStats } from "../refresh-stats";
import { loadStatsStore } from "../storage";
import type { RefreshResult } from "../types";

interface RunResult extends RefreshResult {
  error?: Error;
}

interface QueuedRun {
  mode: RefreshMode;
  result: Promise<RunResult>;
}

interface ShownStats {
  projects: Project[];
  rows: ProjectRow[];
}

interface ProjectStatsOptions {
  pollIntervalMs?: number;
}

interface ProjectStatsState {
  rows: ProjectRow[];
  isLoading: boolean;
  error: Error | undefined;
  refresh: () => Promise<RefreshResult>;
  reload: () => void;
}

/**
 * The tracked projects as rows, refreshed through the refresh policy on mount, on `refresh` and on every poll;
 * `reload` only shows what is stored now. Shows no toast or alert itself, because a widget may only do that
 * from an action.
 */
export function useProjectStats(options: ProjectStatsOptions = {}): ProjectStatsState {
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
  const show = useCallback(async (signal: AbortSignal): Promise<ShownStats> => {
    const read = ++readsStarted.current;
    const [projects, store] = await Promise.all([loadProjects(), loadStatsStore()]);
    const rows = toProjectRows(projects, store);
    if (!signal.aborted && read > latestReadShown.current) {
      latestReadShown.current = read;
      setRows(rows);
      setError(undefined);
    }
    return { projects, rows };
  }, []);

  const showError = useCallback((signal: AbortSignal, shownError: Error) => {
    if (!signal.aborted) {
      setError(shownError);
    }
  }, []);

  const run = useCallback(
    async (mode: RefreshMode): Promise<RunResult> => {
      const signal = lifetime.current;
      if (!signal || signal.aborted) {
        return { attempted: 0, staleRows: 0 };
      }
      try {
        const { projects } = await show(signal);
        const { attempted } = await refreshStats(projects, { mode, token: readGitHubToken(), signal });
        // Read the list again: a project added, moved or removed during the run must not reappear as it was.
        const { rows } = await show(signal);
        return { attempted, staleRows: rows.filter((row) => row.staleNote).length };
      } catch (caught) {
        const storageError = toError(caught);
        showError(signal, storageError);
        return { attempted: 0, staleRows: 0, error: storageError };
      }
    },
    [show, showError],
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
    const { error: storageError, ...result } = await schedule("manual");
    if (storageError) {
      throw storageError;
    }
    return result;
  }, [schedule]);

  // Does not wait for a run in progress: an add, move or remove shows at once, and needs no fetch.
  const reload = useCallback(() => {
    const signal = lifetime.current;
    if (!signal || signal.aborted) {
      return;
    }
    show(signal).catch((caught: unknown) => {
      showError(signal, toError(caught));
    });
  }, [show, showError]);

  return { rows, isLoading, error, refresh, reload };
}
