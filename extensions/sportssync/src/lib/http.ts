export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 10_000;

/** Gives up after `timeoutMs`, so one stalled request can't leave a view loading forever. */
export async function getJson<T>(url: string, init?: RequestInit, timeoutMs = TIMEOUT_MS): Promise<T> {
  try {
    return await request<T>(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    if (e instanceof Error && e.name === "TimeoutError") {
      throw new Error(`${new URL(url).host} didn't respond within ${timeoutMs / 1000} seconds.`);
    }
    throw e;
  }
}

async function request<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let detail = "";
    try {
      detail = (await res.text()).slice(0, 200);
    } catch {
      // body unreadable; status alone is enough
    }
    throw new HttpError(
      res.status,
      `${res.status} ${res.statusText} from ${new URL(url).host}${detail ? `: ${detail}` : ""}`,
    );
  }
  return (await res.json()) as T;
}
