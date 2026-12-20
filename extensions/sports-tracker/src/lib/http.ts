export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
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
