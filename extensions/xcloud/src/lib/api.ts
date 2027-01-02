import { LocalStorage, getPreferenceValues } from "@raycast/api";
import { createHash } from "node:crypto";
import type {
  Alert,
  Monitoring,
  Overview,
  Page,
  RebootOperation,
  Server,
  Service,
  Site,
  SiteEvent,
  SudoUser,
  Team,
  TodoList,
  TodoStatus,
  UpdateOperation,
  Vulnerability,
  WordPressUpdates,
} from "./types";

const DEFAULT_URL = "https://app.xcloud.host";
const TIMEOUT_MS = 60_000;
export const PAGE_SIZE = 50;
/** The most to-dos xCloud sends. This list has no pages. */
export const MAX_TODOS = 50;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly dashboardUrl?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Origin of the dashboard. The token is sent there, so anything but https is refused. */
export function dashboardOrigin(): string {
  const value = getPreferenceValues<Preferences>().dashboardUrl?.trim() || DEFAULT_URL;
  let url: URL;
  try {
    url = new URL(value.includes("://") ? value : `https://${value}`);
  } catch {
    throw new ApiError(`"${value}" is not a valid dashboard URL`, 0, "invalid_url");
  }
  if (url.protocol !== "https:") throw new ApiError("The dashboard URL must start with https://", 0, "invalid_url");
  return url.origin;
}

/** The API sends some links as paths. Returns undefined for anything that is not a web address. */
export function dashboardLink(link?: string | null): string | undefined {
  if (!link) return undefined;
  try {
    const url = new URL(link, dashboardOrigin());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function apiToken(): string {
  return getPreferenceValues<Preferences>().apiToken.trim();
}

/** Keeps saved teams and cached lists of different tokens apart, without storing the token. */
function accountKey(): string {
  return createHash("sha256").update(`${dashboardOrigin()}|${apiToken()}`).digest("hex").slice(0, 16);
}

export async function getSelectedTeam(): Promise<Team | undefined> {
  const saved = await LocalStorage.getItem<string>(`team:${accountKey()}`);
  return saved ? (JSON.parse(saved) as Team) : undefined;
}

export async function selectTeam(team: Team): Promise<void> {
  await LocalStorage.setItem(`team:${accountKey()}`, JSON.stringify({ uuid: team.uuid, name: team.name }));
}

/** Cache key for lists: the same account and team always give the same value. */
export async function getScope(): Promise<string> {
  return `${accountKey()}:${(await getSelectedTeam())?.uuid ?? "default"}`;
}

type Query = Record<string, string | number | boolean | undefined>;
type RequestOptions = { method?: "GET" | "POST" | "PUT"; body?: unknown; query?: Query; allTeams?: boolean };

function messageFor(status: number, payload: { message?: string; errors?: Record<string, unknown> }, retry?: string) {
  if (status === 401) return "Your API token is invalid or has expired";
  if (status === 429) {
    const seconds = payload.errors?.retry_after ?? retry;
    return seconds ? `Too many requests. Try again in ${seconds} seconds` : "Too many requests. Try again in a minute";
  }
  if (payload.errors?.code === "forbidden_ability") return "Your API token does not have permission for this";
  return payload.message || `xCloud answered with status ${status}`;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const url = new URL(`${dashboardOrigin()}/api/v1${path}`);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }

  const team = options.allTeams ? undefined : await getSelectedTeam();
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      method: options.method ?? "GET",
      headers: {
        Authorization: `Bearer ${apiToken()}`,
        Accept: "application/json",
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(team ? { "X-Team-Id": team.uuid } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // The connection can also drop while the body arrives
    text = await response.text();
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new ApiError(timedOut ? "xCloud took too long to answer" : `Could not reach ${url.host}`, 0, "network");
  }

  let payload: { success?: boolean; message?: string; data?: T; errors?: Record<string, unknown> };
  try {
    payload = JSON.parse(text);
  } catch {
    throw new ApiError(`xCloud answered with status ${response.status} and no readable data`, response.status);
  }

  if (!response.ok || payload.success === false) {
    const { code, dashboard_url: dashboardUrl } = payload.errors ?? {};
    const link = code === "forbidden_ability" ? "/user/api-tokens" : dashboardUrl;
    throw new ApiError(
      messageFor(response.status, payload, response.headers.get("Retry-After") ?? undefined),
      response.status,
      typeof code === "string" ? code : undefined,
      typeof link === "string" ? dashboardLink(link) : undefined,
    );
  }
  return payload.data as T;
}

const id = encodeURIComponent;

/** Reads every page of a list that is shown as a whole. */
async function allPages<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const result = await request<Page<T>>(path, { query: { per_page: 100, page } });
    items.push(...result.items);
    if (result.items.length === 0 || page >= result.pagination.last_page) return items;
  }
}

export const api = {
  teams: () => request<Team[]>("/teams", { allTeams: true }),
  overview: () => request<Overview>("/overview"),

  servers: (query: { search?: string; page?: number }) =>
    request<Page<Server>>("/servers", { query: { per_page: PAGE_SIZE, ...query } }),
  server: (uuid: string) => request<Server>(`/servers/${id(uuid)}`),
  monitoring: (uuid: string) => request<Monitoring | null>(`/servers/${id(uuid)}/monitoring`),
  services: async (uuid: string) => (await request<{ items: Service[] }>(`/servers/${id(uuid)}/services`)).items,
  restartService: (uuid: string, service: string, version?: string) =>
    request<null>(`/servers/${id(uuid)}/services/restart`, { method: "POST", body: { service, version } }),
  sudoUsers: (uuid: string) => allPages<SudoUser>(`/servers/${id(uuid)}/sudo-users`),
  reboot: (uuid: string) => request<RebootOperation>(`/servers/${id(uuid)}/reboots`, { method: "POST" }),
  rebootStatus: (uuid: string, operation: string) =>
    request<RebootOperation>(`/servers/${id(uuid)}/reboots/${id(operation)}`),

  sites: (query: { search?: string; type?: string; server_uuid?: string; page?: number }) =>
    request<Page<Site>>("/sites", { query: { per_page: PAGE_SIZE, ...query } }),
  site: (uuid: string) => request<Site>(`/sites/${id(uuid)}`),
  siteUser: async (uuid: string) =>
    (await request<{ site_user: string | null }>(`/sites/${id(uuid)}/ssh`)).site_user ?? undefined,
  magicLogin: (uuid: string) => request<{ url: string }>(`/sites/${id(uuid)}/magic-login`, { method: "POST" }),
  purgeCache: (uuid: string) =>
    request<{ caches?: Record<string, "queued" | "skipped"> }>(`/sites/${id(uuid)}/cache/purge-all`, {
      method: "POST",
    }),
  deploy: (uuid: string) => request<{ task_uuid: string }>(`/sites/${id(uuid)}/git/deploy`, { method: "POST" }),
  backup: (uuid: string, type: "local" | "remote") =>
    request<{ task_uuid: string | null }>(`/sites/${id(uuid)}/backup`, { method: "POST", body: { type } }),
  events: (uuid: string, page = 1) =>
    request<Page<SiteEvent>>(`/sites/${id(uuid)}/events`, { query: { per_page: 25, page } }),
  event: (uuid: string, task: string) => request<SiteEvent>(`/sites/${id(uuid)}/events/${id(task)}`),
  vulnerabilities: (uuid: string) => allPages<Vulnerability>(`/sites/${id(uuid)}/vulnerabilities`),
  wordpressUpdates: (uuid: string) => request<WordPressUpdates>(`/sites/${id(uuid)}/wordpress/updates`),
  updateWordPress: (uuid: string, type: "plugin" | "theme" | "core", slugs?: string[]) =>
    request<{ operation: UpdateOperation }>(`/sites/${id(uuid)}/wordpress/update`, {
      method: "POST",
      body: { type, slugs },
    }),
  updateStatus: (uuid: string, operation: string) =>
    request<UpdateOperation>(`/sites/${id(uuid)}/wordpress/operations/${id(operation)}`),

  todos: (status?: "pending" | "ignored" | "snoozed") => request<TodoList>("/todos", { query: { status } }),
  todoAction: (key: string, action: string, body: { target?: string; duration?: string } = {}) =>
    request<unknown>(`/todos/${id(key)}/actions/${id(action)}`, { method: "POST", body }),

  todoStatus: (key: string, target?: string) => request<TodoStatus>(`/todos/${id(key)}/status`, { query: { target } }),

  alerts: (query: { unread?: boolean; page?: number; per_page?: number }) =>
    request<Page<Alert> & { unread_count: number }>("/alerts", {
      // The API reads 1 and 0 here
      query: { per_page: PAGE_SIZE, ...query, unread: query.unread === undefined ? undefined : Number(query.unread) },
    }),
  markAlert: (uuid: string, isRead: boolean) =>
    request<Alert>(`/alerts/${id(uuid)}/read`, { method: "PUT", body: { is_read: isRead } }),
};
