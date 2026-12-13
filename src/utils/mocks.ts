import { vi } from "vitest";

export function makeFetchMock() {
  const fetchMock = vi.fn<typeof fetch>();
  return {
    fetchMock,
    respond(status: number, body?: unknown, headers?: Record<string, string>) {
      const text = body === undefined ? null : typeof body === "string" ? body : JSON.stringify(body);
      fetchMock.mockResolvedValueOnce(new Response(text, { status, headers }));
    },
    requestedUrl(): string {
      return String(fetchMock.mock.calls[0][0]);
    },
    requestedInit(): RequestInit {
      return fetchMock.mock.calls[0][1] ?? {};
    },
  };
}

export function makeLocalStorage(items: Map<string, string>, failingKeys: Set<string> = new Set()) {
  return {
    getItem: vi.fn(async (key: string) => items.get(key)),
    setItem: vi.fn(async (key: string, value: string) => {
      if (failingKeys.has(key)) {
        throw new Error(`Could not write ${key}`);
      }
      items.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      items.delete(key);
    }),
  };
}
