import { vi } from "vitest";

export function makeFetchMock() {
  const fetchMock = vi.fn<typeof fetch>();
  return {
    fetchMock,
    respond: (status: number, body?: unknown, headers?: Record<string, string>) => {
      const text = body === undefined ? null : typeof body === "string" ? body : JSON.stringify(body);
      fetchMock.mockResolvedValueOnce(new Response(text, headers ? { status, headers } : { status }));
    },
    requestedUrl: (): string => {
      const input = fetchMock.mock.calls[0]?.[0];
      return input instanceof Request ? input.url : String(input);
    },
    requestedInit: (): RequestInit => fetchMock.mock.calls[0]?.[1] ?? {},
  };
}

export function makeLocalStorage(items: Map<string, string>, failingKeys: Set<string> = new Set()) {
  return {
    getItem: vi.fn((key: string) => Promise.resolve(items.get(key))),
    setItem: vi.fn((key: string, value: string) => {
      if (failingKeys.has(key)) {
        return Promise.reject(new Error(`Could not write ${key}`));
      }
      items.set(key, value);
      return Promise.resolve();
    }),
    removeItem: vi.fn((key: string) => {
      items.delete(key);
      return Promise.resolve();
    }),
  };
}
