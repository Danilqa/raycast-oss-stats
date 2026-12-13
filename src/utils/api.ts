import { HOUR_MS } from "./date-time";

const TIMEOUT_MS = 8_000;
export const RATE_LIMIT_FALLBACK_MS = HOUR_MS;

export class NotFoundError extends Error {
  override name = "NotFoundError";
}

export class RateLimitedError extends Error {
  override name = "RateLimitedError";
  readonly retryAt: number;

  constructor(message: string, retryAt: number) {
    super(message);
    this.retryAt = retryAt;
  }
}

export class RequestError extends Error {
  override name = "RequestError";
}

export async function get(
  url: string,
  host: string,
  signal: AbortSignal | undefined,
  headers?: Record<string, string>,
): Promise<Response> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const init: RequestInit = { signal: signal ? AbortSignal.any([signal, timeout]) : timeout };
  if (headers) init.headers = headers;
  try {
    return await fetch(url, init);
  } catch {
    throw noResponse(host, signal);
  }
}

export async function readText(response: Response, host: string, signal: AbortSignal | undefined): Promise<string> {
  try {
    return await response.text();
  } catch {
    throw noResponse(host, signal);
  }
}

export async function readJson(response: Response, host: string, signal: AbortSignal | undefined): Promise<unknown> {
  const text = await readText(response, host, signal);
  try {
    return JSON.parse(text);
  } catch {
    throw unreadable(host);
  }
}

export function ensureOk(response: Response, host: string, notFoundMessage: string): void {
  if (response.status === 404) throw new NotFoundError(notFoundMessage);
  if (response.status === 429) {
    throw new RateLimitedError(
      `${host} rate limit reached`,
      retryAfter(response) ?? Date.now() + RATE_LIMIT_FALLBACK_MS,
    );
  }
  if (!response.ok) throw new RequestError(`${host} returned an error (${response.status})`);
}

export function retryAfter(response: Response): number | undefined {
  const value = response.headers.get("retry-after");
  if (value === null || value.trim() === "") return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Date.now() + seconds * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : date;
}

export function unreadable(host: string): RequestError {
  return new RequestError(`Unexpected response from ${host}`);
}

function noResponse(host: string, signal: AbortSignal | undefined): unknown {
  // Pass the caller's abort through, so a cancelled fetch is not counted as a failure.
  return signal?.aborted ? signal.reason : new RequestError(`${host} didn't respond`);
}
