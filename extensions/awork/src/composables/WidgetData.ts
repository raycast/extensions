import { Account, cachedAccount, saveAccount } from "./WidgetCache";
import type { Cache } from "@raycast/api";
import { fetchWithTimeout } from "./HttpClient";
import { localDay } from "./TaskPayload";
import { taskSources, TaskView, taskViewQuery } from "./TaskViews";
import { baseURI, getTokens, refreshToken } from "./WebClient";

export class WidgetError extends Error {
  constructor(public status: number) {
    super(
      ({ 401: "Sign in to awork", 403: "Access denied", 429: "Too many requests" } as Record<number, string>)[status] ??
        "Couldn't refresh awork",
    );
  }
}

export type Query = Record<string, string>;
export type WidgetRequest = (path: string, query?: Query) => Promise<Response>;
export type WidgetSession = { request: WidgetRequest; userId: string; url: string };

async function identify(response: Response): Promise<Account> {
  if (!response.ok) throw new WidgetError(response.status);
  const me = (await response.json()) as { id: string; workspace: { url: string } };
  const workspace = me?.workspace?.url;
  if (typeof me?.id !== "string" || !me.id || typeof workspace !== "string" || !workspace)
    throw new Error("Missing awork account");
  const url = new URL(workspace.includes("://") ? workspace : "https://" + workspace);
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Invalid workspace");
  return { userId: me.id, url: url.origin };
}

export async function lookupWidgetAccount(accessToken: string, signal: AbortSignal): Promise<Account> {
  return identify(
    await fetchWithTimeout(baseURI + "/me", { headers: { Authorization: "Bearer " + accessToken }, signal }, 10000),
  );
}

export async function widgetSession(signal: AbortSignal, cache?: Cache): Promise<WidgetSession> {
  const tokens = await getTokens({ allowUserInteraction: false });
  if (!tokens) throw new WidgetError(401);
  let identity = cache && cachedAccount(cache, tokens.accessToken);
  async function renew() {
    const renewed = await refreshToken({ allowUserInteraction: false });
    if (!renewed) throw new WidgetError(401);
    if (identity) {
      // A concurrent sign-in could have replaced the account while this request was running.
      const current = await lookupWidgetAccount(renewed.accessToken, signal);
      if (identity.userId !== current.userId || identity.url !== current.url) throw new WidgetError(403);
      if (cache) saveAccount(cache, renewed.accessToken, current);
    }
    return renewed;
  }
  // All parallel reads in this run share one silent retry, even if several return 401.
  let retry: ReturnType<typeof renew> | undefined;
  const request: WidgetRequest = async (path, query = {}) => {
    const url = new URL(baseURI + "/" + path);
    url.search = new URLSearchParams(query).toString();
    const read = (token: string) =>
      fetchWithTimeout(url, { headers: { Authorization: "Bearer " + token }, signal }, 10000);
    signal.throwIfAborted();
    const active = await retry;
    let response = await read(active?.accessToken ?? tokens.accessToken);
    if (response.status === 401 && !active) {
      retry ??= renew();
      const renewed = await retry;
      response = await read(renewed.accessToken);
    }
    if (!response.ok) throw new WidgetError(response.status);
    return response;
  };
  if (!identity) {
    identity = await identify(await request("me"));
    const active = await retry;
    if (cache) saveAccount(cache, active?.accessToken ?? tokens.accessToken, identity);
  }
  return { request, ...identity };
}

export async function readList<T>(response: Response): Promise<T[]> {
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error("Expected an awork list");
  return data;
}

function total(response: Response) {
  const value = response.headers.get("aw-totalitems");
  return value && /^\d+$/.test(value) ? Number(value) : undefined;
}

export async function* pages<T>(request: WidgetRequest, path: string, query: Query, size = 1000) {
  for (let page = 1; ; page++) {
    const response = await request(path, { ...query, page: String(page), pageSize: String(size) });
    const items = await readList<T>(response);
    yield items;
    const count = total(response);
    if (!items.length || (count !== undefined ? page * size >= count : items.length < size)) return;
  }
}

export async function trackedSeconds({ request, userId }: WidgetSession, now: Date) {
  const filterby =
    `userId eq guid'${userId}' and startDateLocal ge datetime'${localDay(now)}T00:00:00'` +
    ` and startDateLocal lt datetime'${localDay(now, 1)}T00:00:00'`;
  let seconds = 0;
  for await (const entries of pages<{ duration?: number | null }>(request, "timeentries", { filterby })) {
    for (const { duration } of entries) {
      if (typeof duration === "number" && Number.isFinite(duration) && duration > 0) seconds += Math.floor(duration);
    }
  }
  return seconds;
}

export function progress(seconds: number, goal: string) {
  const hours = Number(goal?.trim().replace(",", "."));
  const target = Number.isFinite(hours) && hours > 0 ? Math.min(24, Math.max(0.5, hours)) : 8;
  const ratio = seconds / (target * 3600);
  const minutes = Math.floor(seconds / 60);
  return {
    value: `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`,
    fraction: Math.min(1, ratio),
    subtitle: `${Math.round(ratio * 100)}% of ${target} h`,
  };
}

export async function taskCounts({ request }: WidgetSession, now: Date, view: TaskView) {
  const sources = view === "all" ? taskSources : [view];
  return Promise.all(
    sources.map(async (source) => {
      const { path, query } = taskViewQuery(source, now);
      const response = await request(path, { ...query, page: "1", pageSize: "1" });
      let count = total(response);
      if (count === undefined) {
        count = 0;
        for await (const tasks of pages(request, path, query)) count += tasks.length;
      }
      return { source, count };
    }),
  );
}
