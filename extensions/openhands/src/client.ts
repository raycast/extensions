export type Server = { server: string; sessionKey?: string; canvas?: string };
export const approval = "waiting_for_confirmation";
export type Filter = "all" | typeof approval | "running";
export type Conversation = {
  id: string;
  title: string;
  status: string;
  workspace?: string;
  updated?: Date;
};

export class AuthenticationError extends Error {}

export function baseURL(value: string) {
  const url = URL.parse(value?.trim() ?? "");
  if (!url || url.username || url.password || url.search || url.hash) {
    throw new Error(
      "Enter a server URL without credentials, query parameters or fragments.",
    );
  }
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new Error("Use HTTPS for remote servers or HTTP on localhost.");
  }
  return url.href.replace(/\/+$/, "");
}

export function link(settings: Server, id: string) {
  return (
    baseURL(settings.canvas?.trim() || settings.server) +
    "/conversations/" +
    encodeURIComponent(id)
  );
}

const invalid =
  "Check your Agent Server URL and version. Expected an OpenHands conversations API.";

async function read(
  settings: Server,
  endpoint: "search" | "count",
  params: URLSearchParams,
) {
  const base = baseURL(settings.server);
  const key = settings.sessionKey?.trim();
  const url = base + "/api/conversations/" + endpoint + "?" + params;
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: "application/json",
        ...(key && { "X-Session-API-Key": key }),
      },
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
  } catch {
    throw new Error(
      "Start OpenHands and check the Agent Server URL in Preferences.",
    );
  }
  if ([401, 403].includes(response.status))
    throw new AuthenticationError("Check the Session API Key in Preferences.");
  if (!response.ok)
    throw new Error(
      "Agent Server returned HTTP " +
        response.status +
        ". Check the server URL and version.",
    );
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new Error(invalid);
  }
}

function asConversation(value: unknown): Conversation {
  if (!value || typeof value !== "object") throw new Error(invalid);
  const row = value as Record<string, unknown>;
  if (
    typeof row.id !== "string" ||
    !/^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(
      row.id,
    ) ||
    typeof row.execution_status !== "string" ||
    !row.execution_status
  )
    throw new Error(invalid);
  const directory = (row.workspace as { working_dir?: unknown } | null)
    ?.working_dir;
  const title = typeof row.title === "string" ? row.title.trim() : "";
  const updated =
    typeof row.updated_at === "string" ? new Date(row.updated_at) : undefined;
  // Do not retain agent, provider, or tool configuration returned by the server.
  return {
    id: row.id,
    title: title || "Conversation " + row.id.slice(0, 8),
    status: row.execution_status,
    workspace:
      typeof directory === "string"
        ? directory.split(/[\\/]/).filter(Boolean).pop()
        : undefined,
    updated:
      updated && Number.isFinite(updated.getTime()) ? updated : undefined,
  };
}

export async function page(settings: Server, filter: Filter, cursor?: string) {
  const params = new URLSearchParams({
    limit: "50",
    sort_order: "UPDATED_AT_DESC",
  });
  if (filter !== "all") params.set("status", filter);
  if (cursor) params.set("page_id", cursor);
  const result = (await read(settings, "search", params)) as {
    items?: unknown;
    next_page_id?: unknown;
  } | null;
  if (!Array.isArray(result?.items)) throw new Error(invalid);
  const next = result.next_page_id;
  if (next != null && typeof next !== "string") throw new Error(invalid);
  const data = result.items.map(asConversation);
  if (filter !== "all" && data.some((row) => row.status !== filter))
    throw new Error(invalid);
  return {
    data,
    cursor: next || undefined,
    hasMore: !!next && next !== cursor,
  };
}

async function count(settings: Server, status: Exclude<Filter, "all">) {
  const result = await read(settings, "count", new URLSearchParams({ status }));
  if (typeof result !== "number" || !Number.isSafeInteger(result) || result < 0)
    throw new Error(invalid);
  return result;
}

export async function counts(settings: Server) {
  const [waiting, running] = await Promise.allSettled([
    count(settings, approval),
    count(settings, "running"),
  ]);
  if (waiting.status === "rejected" && running.status === "rejected")
    throw waiting.reason;
  return {
    waiting: waiting.status === "fulfilled" ? waiting.value : undefined,
    running: running.status === "fulfilled" ? running.value : undefined,
  };
}
