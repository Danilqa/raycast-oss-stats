export interface DeadlineSignals {
  caller: AbortSignal | undefined;
  requests: AbortSignal;
}

/** Runs `work` with signals that abort when the caller's does or when the deadline passes. */
export async function withDeadline<T>(
  deadline: number,
  caller: AbortSignal | undefined,
  reason: string,
  work: (signals: DeadlineSignals) => Promise<T>,
): Promise<T> {
  const budget = new AbortController();
  // A plain timer rather than AbortSignal.timeout, which test fake timers cannot advance.
  const timer = setTimeout(() => budget.abort(new Error(reason)), Math.max(0, deadline - Date.now()));
  try {
    return await work({ caller, requests: caller ? AbortSignal.any([caller, budget.signal]) : budget.signal });
  } finally {
    clearTimeout(timer);
  }
}
