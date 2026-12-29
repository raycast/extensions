import { getPreferenceValues } from "@raycast/api";

export interface ExtensionPreferences {
  siteUrl: string;
  portalUrl: string;
  username: string;
  applicationPassword: string;
  defaultBoardId?: string;
  language?: "en" | "zh";
  tideIntegration?: boolean;
  tideShortcutName?: string;
  quitTideOnStop?: boolean;
  closeOnTimerToggle?: boolean;
}

export class FluentBoardsApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "FluentBoardsApiError";
    this.status = status;
    this.code = code;
  }
}

export function getNormalizedUrls() {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const siteUrl = prefs.siteUrl.replace(/\/+$/, "");
  const portalUrl = prefs.portalUrl.replace(/\/+$/, "");
  return { ...prefs, siteUrl, portalUrl };
}

export function getBoardPortalUrl(boardId: number, taskId?: number): string {
  const { portalUrl } = getNormalizedUrls();
  if (taskId) {
    return `${portalUrl}#/boards/${boardId}/tasks/${taskId}`;
  }
  return `${portalUrl}#/boards/${boardId}`;
}

export function getPortalPageUrl(page: "dashboard" | "reports"): string {
  const { portalUrl } = getNormalizedUrls();
  return page === "dashboard" ? `${portalUrl}#/` : `${portalUrl}#/reports`;
}

export function getAuthHeader(): string {
  const { username, applicationPassword } = getNormalizedUrls();
  const token = Buffer.from(`${username}:${applicationPassword}`).toString(
    "base64",
  );
  return `Basic ${token}`;
}

/** Build a query string, supporting arrays as `key[]=a&key[]=b`. */
export function buildQuery(
  params: Record<
    string,
    string | number | boolean | undefined | null | (string | number)[]
  >,
): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      for (const v of value) {
        parts.push(
          `${encodeURIComponent(key)}[]=${encodeURIComponent(String(v))}`,
        );
      }
    } else {
      parts.push(
        `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`,
      );
    }
  }
  return parts.length ? `?${parts.join("&")}` : "";
}

/** Request against the core WordPress REST API (e.g. /wp/v2/users/me). */
export async function wpRequest<T>(endpoint: string): Promise<T> {
  const { siteUrl } = getNormalizedUrls();
  const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const response = await fetch(`${siteUrl}/wp-json${cleanEndpoint}`, {
    headers: { Authorization: getAuthHeader() },
  });
  const text = await response.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new FluentBoardsApiError(
      `Invalid JSON response (HTTP ${response.status})`,
      response.status,
    );
  }
  if (!response.ok) {
    const msg =
      (data as { message?: string })?.message ??
      `Request failed with status ${response.status}`;
    throw new FluentBoardsApiError(msg, response.status);
  }
  return data as T;
}

export interface CurrentUser {
  id: number;
  name: string;
}

export async function getCurrentUser(): Promise<CurrentUser> {
  return wpRequest<CurrentUser>("/wp/v2/users/me?_fields=id,name");
}

export async function fbRequest<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const { siteUrl } = getNormalizedUrls();
  const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const url = `${siteUrl}/wp-json/fluent-boards/v2${cleanEndpoint}`;

  const headers = new Headers(options.headers);
  headers.set("Authorization", getAuthHeader());
  if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const text = await response.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    // 非 JSON 响应（例如被 WAF/Nginx 拦截返回 HTML）
    throw new FluentBoardsApiError(
      `Invalid JSON response (HTTP ${response.status}). Check Nginx/Cloudflare rules.`,
      response.status,
    );
  }

  if (!response.ok) {
    const message =
      (typeof data.message === "string" && data.message) ||
      (Object.keys(data).length > 0 ? JSON.stringify(data) : "") ||
      `Request failed with status ${response.status}`;
    const code = typeof data.code === "string" ? data.code : undefined;
    throw new FluentBoardsApiError(message, response.status, code);
  }

  return data as T;
}
