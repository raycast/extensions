import { getPreferenceValues } from "@raycast/api";

export type Preferences = {
  serverUrl: string;
  apiToken: string;
};
export type Task = {
  id: string;
  title: string;
  description?: string;
  project_id?: string;
  due?: unknown;
  priority?: number;
  estimate_minutes?: number | null;
  completed_at?: string | null;
  deleted_at?: string | null;
};
export type Project = {
  id: string;
  name: string;
  color?: string;
  description?: string;
  archived?: boolean;
  deleted_at?: string | null;
};

export function preferences(): {
  serverUrl: string;
  apiToken: string;
} {
  const value = getPreferenceValues<Preferences>();
  const apiToken = value.apiToken;
  if (!value.serverUrl || !apiToken)
    throw new Error(
      "Set your OpenTodo server URL and API token in the extension preferences.",
    );
  return { serverUrl: value.serverUrl.replace(/\/+$/, ""), apiToken };
}

export async function request<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const { serverUrl, apiToken } = preferences();
  const response = await fetch(`${serverUrl}/api/v1${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  if (!response.ok) {
    let message = `OpenTodo returned ${response.status} for ${path}`;
    try {
      const body = (await response.json()) as {
        error?: { message?: string; code?: string };
      };
      message = `${body.error?.message ?? body.error?.code ?? message} (${response.status} ${path})`;
      if (response.status === 401) {
        message +=
          ". Check the API token passed to this command in Raycast preferences.";
      }
    } catch {
      /* use status */
    }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
