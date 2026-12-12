import { Cache, LocalStorage } from "@raycast/api";
import { BUSY_API_URL, FIREBASE_TOKEN_URL, Office, getLogin } from "./config";
import {
  type BookingEntry,
  type DayCapacity,
  nextDay,
  parseEntries,
  parsePlanner,
  parseProjects,
} from "./bookings-store";
import { clearOffices, getOffices, syncOffices } from "./offices";

const cache = new Cache({ namespace: "busy-auth" });
/** Where the access token was kept before: Cache is plain files, so it moved to LocalStorage. */
const LEGACY_TOKEN_KEY = "access-token";
/** LocalStorage (encrypted by Raycast): the access token and the account it belongs to. */
const TOKEN_KEY = "busy-access-token";
/** Set when Busy refused the login, so the widget and search can say so after a background run. */
const AUTH_ERROR_KEY = "authError";
const TIMEOUT_MS = 20_000;
/** Safety net against a server that keeps answering full pages. */
const MAX_PROJECT_PAGES = 20;

export class BusyAuthError extends Error {}

/** The message of the last refused login, until a login works again. */
export function authErrorMessage(): string | undefined {
  return cache.get(AUTH_ERROR_KEY) || undefined;
}

function clearAuthError(): void {
  if (cache.has(AUTH_ERROR_KEY)) cache.remove(AUTH_ERROR_KEY);
}

/** Busy answered 403: you may not see this, or the workspace is not the active one. */
export class BusyNoAccessError extends Error {}

interface StoredToken {
  token: string;
  expiresAt: number;
  /** Which refresh token produced it, so a changed preference invalidates it. */
  source: string;
  /** The Firebase user the token is for: the Busy account. */
  userId?: string;
}

function loginSource(): string | undefined {
  try {
    return getLogin().refreshToken.slice(-12);
  } catch {
    return undefined;
  }
}

async function storedToken(): Promise<StoredToken | undefined> {
  if (cache.has(LEGACY_TOKEN_KEY)) cache.remove(LEGACY_TOKEN_KEY);
  const raw = await LocalStorage.getItem<string>(TOKEN_KEY);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as StoredToken;
  } catch {
    return undefined;
  }
}

/**
 * The Busy account of the login in preferences, once a token has been fetched with it.
 * Undefined right after the login changed, until Busy has been asked.
 */
export async function currentAccountId(): Promise<string | undefined> {
  const stored = await storedToken();
  return stored && stored.source === loginSource() ? stored.userId : undefined;
}

async function getAccessToken(force = false): Promise<string> {
  const { refreshToken, apiKey } = getLogin();
  const source = refreshToken.slice(-12);
  const previous = await storedToken();

  if (!force && previous && previous.source === source && previous.expiresAt > Date.now() + 60_000) {
    return previous.token;
  }

  const response = await fetch(`${FIREBASE_TOKEN_URL}?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "*/*" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 400 || response.status === 401) {
    const error = new BusyAuthError("Busy login expired. Copy your login from app.busy.no again (see README).");
    cache.set(AUTH_ERROR_KEY, error.message);
    throw error;
  }
  if (!response.ok) throw new Error(`Could not log in to Busy (${response.status}).`);
  const json = (await response.json()) as { access_token: string; expires_in?: string; user_id?: string };
  const expiresIn = Number(json.expires_in ?? 3600) * 1000;
  // Another account: its offices are not yours. Saved people and bookings are checked by account.
  if (previous?.userId && json.user_id && previous.userId !== json.user_id) clearOffices();
  const next: StoredToken = {
    token: json.access_token,
    expiresAt: Date.now() + expiresIn,
    source,
    userId: json.user_id,
  };
  await LocalStorage.setItem(TOKEN_KEY, JSON.stringify(next));
  clearAuthError();
  return json.access_token;
}

async function request<T>(path: string, init: { method?: string; body?: unknown } = {}, retried = false): Promise<T> {
  const token = await getAccessToken(retried);
  const response = await fetch(`${BUSY_API_URL}${path}`, {
    method: init.method ?? "GET",
    headers: {
      accept: "application/json",
      "accept-language": "no",
      authorization: token,
      "content-type": "application/json",
      "cache-control": "no-cache",
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // The ID token carries the active workspace (claim `workspaceId`). After a switch made
  // elsewhere (browser, another command) a cached token still names the old one and Busy
  // answers 403, so retry once with a fresh token before treating it as no access.
  if ((response.status === 401 || response.status === 403) && !retried) return request<T>(path, init, true);
  if (response.status === 403) {
    throw new BusyNoAccessError(`Busy answered 403 on ${init.method ?? "GET"} ${path}`);
  }
  if (!response.ok) {
    throw new Error(`Busy answered ${response.status} on ${init.method ?? "GET"} ${path}`);
  }
  clearAuthError();
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** A user as returned by /workspaces/{id}/users. Only displayName, id and active are relied on. */
export interface BusyApiUser {
  id: number | string;
  displayName?: string;
  active?: boolean;
  [key: string]: unknown;
}

interface AccountMe {
  lastActiveUserObject?: {
    id: number | string;
    canViewOthersTimeline?: boolean;
    workspace?: { id: number | string; name?: string };
  };
}

/** One row of /accounts/me/users: you as a user in one workspace. */
interface AccountUser {
  userId: number | string;
  workspaceId: number | string;
  workspaceName?: string;
  active?: boolean;
}

/** Every workspace you are an active user in, as offices named after the workspace. */
export async function fetchMyWorkspaces(): Promise<Office[]> {
  const rows = await request<AccountUser[]>("/accounts/me/users");
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row) => row.active === true && row.workspaceName)
    .map((row) => ({
      name: row.workspaceName!.normalize("NFC"),
      id: String(row.workspaceId),
      myUserId: String(row.userId),
    }));
}

/** Your account's active workspace and what you may see in it. */
export async function fetchMe(): Promise<{ activeWorkspaceId?: string; canViewOthersTimeline?: boolean }> {
  const me = await request<AccountMe>("/accounts/me?expand=lastActiveUser.workspace.partner");
  const user = me?.lastActiveUserObject;
  const workspaceId = user?.workspace?.id;
  return {
    activeWorkspaceId: workspaceId === undefined ? undefined : String(workspaceId),
    canViewOthersTimeline: user?.canViewOthersTimeline,
  };
}

/** The office that is active in Busy right now (shared with the browser). */
export async function fetchActiveOffice(): Promise<Office | undefined> {
  const { activeWorkspaceId } = await fetchMe();
  if (activeWorkspaceId === undefined) return undefined;
  const match = (offices: Office[]) => offices.find((o) => o.id === activeWorkspaceId);
  // A cached list that does not know this workspace may be stale: look again once.
  return match(getOffices()) ?? match(await syncOffices());
}

/** Makes `office` the active Busy workspace. Returns false when it already was. */
export async function switchToOffice(office: Office): Promise<boolean> {
  const active = await fetchActiveOffice();
  if (active?.id === office.id) return false;
  await request("/accounts/me", { method: "PATCH", body: { lastActiveUserId: office.myUserId } });
  // Busy needs a moment before the new workspace is served.
  await new Promise((resolve) => setTimeout(resolve, 500));
  // The token names the workspace it was issued for: get one for the new workspace.
  await getAccessToken(true);
  return true;
}

/** Users of a workspace. Busy only serves this for the active workspace. */
export async function fetchWorkspaceUsers(officeId: string): Promise<BusyApiUser[]> {
  const raw = await request<unknown>(`/workspaces/${officeId}/users`);
  if (Array.isArray(raw)) return raw as BusyApiUser[];
  if (raw && typeof raw === "object") {
    for (const key of ["users", "data", "items"]) {
      const inner = (raw as Record<string, unknown>)[key];
      if (Array.isArray(inner)) return inner as BusyApiUser[];
    }
  }
  return [];
}

/**
 * Every hour entry (booking) in a workspace on `date`. Busy only serves the active workspace.
 * Checked against real data on 2026-12-12: `toDate` is exclusive (`toDate=date` returns
 * nothing, `toDate=date+1` returns exactly that day), and there is no paging. The minutes
 * of a day's entries matched the planner's `totalHours` for every user on seven weekdays,
 * and a three-month range returned 1152 entries in one answer. The web app does not page
 * this endpoint either.
 */
export async function fetchWorkspaceEntries(workspaceId: string, date: string): Promise<BookingEntry[]> {
  return parseEntries(await request<unknown>(`/workspaces/${workspaceId}/hourEntries?${dayQuery(date)}`));
}

/** Your own hour entries on `date`, for the user you are in the active workspace. */
export async function fetchMyEntries(userId: string, date: string): Promise<BookingEntry[]> {
  return parseEntries(await request<unknown>(`/users/${userId}/hourEntries?${dayQuery(date)}`));
}

/** Capacity and booked hours per user on `date`, from the planner. */
export async function fetchPlannerDay(workspaceId: string, date: string): Promise<Record<string, DayCapacity>> {
  const raw = await request<unknown>(`/planner/${workspaceId}?${dayQuery(date)}&dataType=hours&groupBy=users`);
  return parsePlanner(raw, date);
}

/**
 * Project ID → name. Busy pages this list with `limit` and `offset`. Stops after
 * MAX_PROJECT_PAGES pages, or when a page adds no new projects (offset ignored).
 */
export async function fetchProjects(workspaceId: string): Promise<Record<string, string>> {
  const limit = 1000;
  const projects: Record<string, string> = {};
  for (let pageIndex = 0; pageIndex < MAX_PROJECT_PAGES; pageIndex++) {
    const page = await request<unknown>(
      `/workspaces/${workspaceId}/projects?limit=${limit}&offset=${pageIndex * limit}`,
    );
    const before = Object.keys(projects).length;
    Object.assign(projects, parseProjects(page));
    if (!Array.isArray(page) || page.length < limit || Object.keys(projects).length === before) break;
  }
  return projects;
}

function dayQuery(date: string): string {
  return `fromDate=${date}&toDate=${nextDay(date)}`;
}
