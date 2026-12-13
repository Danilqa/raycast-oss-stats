// Kept apart, so a caller can tell its own cancellation from the deadline.
export interface DeadlineSignals {
  caller: AbortSignal | undefined;
  requests: AbortSignal;
}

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
