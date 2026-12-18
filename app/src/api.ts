export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://inventrix-nu.vercel.app")
  .replace(/\/+$/, "")
  .replace(/\/api$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
  }
}

let token: string | null = null;
let onExpired = () => {};

export const setToken = (value: string | null) => {
  token = value;
};
export const onSessionExpired = (handler: () => void) => {
  onExpired = handler;
};
export const authHeaders = (): Record<string, string> =>
  token ? { Authorization: `Bearer ${token}` } : {};

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 30_000);
  let response: Response;
  try {
    response = await fetch(API_URL + path, {
      method: options.method ?? "GET",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: abort.signal,
    });
  } catch {
    throw new ApiError("No connection. Check your internet and try again.", 0);
  } finally {
    clearTimeout(timer);
  }

  const json = await response.json().catch(() => null);
  if (!json) {
    throw new ApiError("The server could not handle this. Try again shortly.", response.status);
  }
  if (!json.ok) {
    if (response.status === 401 && token) onExpired();
    throw new ApiError(json.error?.message ?? "Something went wrong", response.status);
  }
  return json.data as T;
}
