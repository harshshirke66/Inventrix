export interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: {
    message: string;
    details?: unknown;
  };
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  // A crashed or waking server answers with an HTML page rather than JSON.
  const payload = (await res.json().catch(() => ({ ok: false }))) as ApiEnvelope<T>;
  if (!res.ok || !payload.ok) {
    if (payload.error?.message === "Authentication required" && typeof window !== "undefined") {
      window.location.assign("/login");
    }
    throw new ApiClientError(
      payload.error?.message ?? `Request failed (${res.status})`,
      res.status,
      payload.error?.details
    );
  }
  return payload.data as T;
}
