export type Server = { server: string; sessionKey?: string; canvas?: string };
export const approval = "waiting_for_confirmation";
type ActiveStatus = typeof approval | "running";
export type Filter = "all" | "archived" | ActiveStatus;
export type Conversation = {
  id: string;
  title: string;
  status: string;
  archived: boolean;
  workspace?: string;
  updated?: Date;
};

export class AuthenticationError extends Error {}

export function baseURL(value: string) {
  const raw = value?.trim() ?? "";
  const url = URL.parse(raw);
  // URL.search and URL.hash are empty even for a trailing "?" or "#".
  // Both would swallow the API path we append to the base URL.
  if (
    !url ||
    !/^https?:\/\/[^/]/i.test(raw) ||
    /[\s\\?#]/.test(raw) ||
    url.username ||
    url.password
  ) {
    throw new Error(
      "Enter a full URL without credentials, query parameters or fragments.",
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
  signal?: AbortSignal,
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
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(8000)])
        : AbortSignal.timeout(8000),
      redirect: "error",
    });
  } catch {
    signal?.throwIfAborted();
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
    signal?.throwIfAborted();
    throw new Error(invalid);
  }
}

function asConversation(value: unknown, archived: boolean): Conversation {
  if (!value || typeof value !== "object") throw new Error(invalid);
  const row = value as Record<string, unknown>;
  if (
    typeof row.id !== "string" ||
    !/^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(
      row.id,
    ) ||
    typeof row.execution_status !== "string" ||
    !row.execution_status ||
    Boolean(row.archived_at) !== archived
  )
    throw new Error(invalid);
  const directory = (row.workspace as { working_dir?: unknown } | null)
    ?.working_dir;
  const title = typeof row.title === "string" ? row.title.trim() : "";
  const updated =
    typeof row.updated_at === "string" ? new Date(row.updated_at) : undefined;
  // Agent Canvas also archives via tags, and groups lost runtimes with the archive.
  const tags = row.tags as { archived?: unknown } | null;
  const runtime = row.runtime_info as {
    runtime_status?: unknown;
    can_resume?: unknown;
  } | null;
  // Do not retain agent, provider, or tool configuration returned by the server.
  return {
    id: row.id,
    title: title || "Conversation " + row.id.slice(0, 8),
    status: row.execution_status,
    archived:
      archived ||
      tags?.archived === "true" ||
      row.sandbox_status === "MISSING" ||
      (runtime?.runtime_status === "missing" && runtime.can_resume === false),
    workspace:
      typeof directory === "string"
        ? directory.split(/[\\/]/).filter(Boolean).pop()
        : undefined,
    updated:
      updated && Number.isFinite(updated.getTime()) ? updated : undefined,
  };
}

export async function page(
  settings: Server,
  filter: Filter,
  cursor?: string,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({
    limit: "50",
    sort_order: "UPDATED_AT_DESC",
  });
  if (filter === "archived") params.set("archived", "true");
  else if (filter !== "all") params.set("status", filter);
  if (cursor) params.set("page_id", cursor);
  const result = (await read(settings, "search", params, signal)) as {
    items?: unknown;
    next_page_id?: unknown;
  } | null;
  if (!Array.isArray(result?.items)) throw new Error(invalid);
  const next = result.next_page_id;
  if (next != null && typeof next !== "string") throw new Error(invalid);
  const data = result.items.map((row) =>
    asConversation(row, filter === "archived"),
  );
  if (
    filter !== "all" &&
    filter !== "archived" &&
    data.some((row) => row.status !== filter)
  )
    throw new Error(invalid);
  return {
    data,
    cursor: next || undefined,
    hasMore: !!next && next !== cursor,
  };
}

type Cursor = { source: Filter; next?: string; visited: Set<string> };

export async function searchPage(
  settings: Server,
  filter: Filter,
  cursor?: Cursor,
  signal?: AbortSignal,
) {
  // The server archive and the Canvas archive live in separate result sets.
  // Execution filters follow /count even when Canvas hides an active agent.
  let current: Cursor = cursor ?? { source: filter, visited: new Set() };
  for (;;) {
    signal?.throwIfAborted();
    const result = await page(settings, current.source, current.next, signal);
    const data =
      filter === "all" || filter === "archived"
        ? result.data.filter((row) => row.archived === (filter === "archived"))
        : result.data;
    const next = result.cursor;
    if (next && !current.visited.has(next)) {
      current.visited.add(next);
      current = { ...current, next };
    } else if (current.source === "archived") {
      current = { source: "all", visited: new Set() };
    } else {
      return { data, hasMore: false };
    }
    // A page may be empty or contain only chats from the other view.
    if (data.length) return { data, cursor: current, hasMore: true };
  }
}

export function searchTerms(item: Conversation) {
  // Keep the original ID for links and clipboard actions.
  const alternateId = item.id.includes("-")
    ? item.id.replaceAll("-", "")
    : item.id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  return [
    item.workspace ?? "",
    item.id,
    alternateId,
    item.status === approval ? "Needs Approval" : item.status,
  ];
}

// Native filtering cannot request the next page when it hides every row.
// Read ahead only until a screen of matches is available, then let Raycast paginate.
export function needsMoreResults(items: Conversation[], query: string) {
  const term = query.trim().toLowerCase();
  if (!term) return items.length < 10;
  let matches = 0;
  for (const item of items) {
    if (
      [item.title, ...searchTerms(item)].some((text) =>
        text.toLowerCase().includes(term),
      )
    ) {
      matches++;
      if (matches >= 10) return false;
    }
  }
  return true;
}

async function count(settings: Server, status: ActiveStatus) {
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
