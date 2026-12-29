import { getPreferenceValues } from "@raycast/api";
import { API, VERSION, errorLine } from "./logic";

/** One call to the ZuvoSign API with the key from the preferences. The key goes only to api.zuvosign.com. */
export class ZuvoError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
  }
}

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { apiKey } = getPreferenceValues<Preferences>();
  const headers: Record<string, string> = {
    authorization: `Bearer ${apiKey.trim()}`,
    accept: "application/json",
    "x-zuvosign-client": `raycast/${VERSION}`,
    "user-agent": `zuvosign-raycast/${VERSION}`,
  };
  let payload: FormData | string | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(API + path, { method, headers, body: payload, redirect: "error" });
  if (!res.ok) {
    const json = await res.json().catch(() => null);
    throw new ZuvoError(
      errorLine(res.status, json),
      res.status,
      (json as { error?: { code?: string } } | null)?.error?.code ?? "",
    );
  }
  const type = res.headers.get("content-type") ?? "";
  return (type.startsWith("application/json") ? res.json() : Buffer.from(await res.arrayBuffer())) as Promise<T>;
}
