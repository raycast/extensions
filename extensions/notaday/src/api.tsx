import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";

export const API_BASE_URL = "https://api.notaday.com";

export type Entry = {
  id: string;
  title: string;
  description?: string;
  type: "task" | "journal" | "routine";
  timeClass?: "" | "due" | "completed";
  completed: boolean;
  backlog: boolean;
  connections: string[];
  channelId?: string;
  workspaceId?: string | null;
  assigneeId?: string | null;
  tagIds: string[];
  createdAt: string;
  updatedAt: string;
  dueDate?: string;
  estimatedDuration?: number | null;
  intervalDays?: number;
  completionCount?: number;
  sortOrder?: number;
};

export type Channel = {
  id: string;
  name: string;
  description?: string;
  color: string;
  archived: boolean;
  workspaceId?: string | null;
};

export type Tag = {
  id: string;
  name: string;
  color: string;
  archived: boolean;
  workspaceId?: string | null;
};

export type SpaceMember = {
  userId: string;
  name: string;
  picture?: string;
  role: "owner" | "member";
};

export type Space = {
  id: string;
  name: string;
  color: string;
  ownerId: string;
  role: "owner" | "member";
  memberCount: number;
  memberLimit: number;
  members: SpaceMember[];
  createdAt: string;
};

export type SpaceInvite = {
  id: string;
  kind: "email" | "link";
  email: string | null;
  token: string | null;
  emailSent?: boolean;
  expiresAt: string;
};

export type CurrentUser = {
  id: string;
  name?: string;
  email: string;
};

export type SpaceFormValues = {
  name: string;
  color: string;
};

export type ChannelFormValues = {
  name: string;
  description: string;
  color: string;
  archived: boolean;
  workspaceId?: string;
};

export type TagFormValues = {
  name: string;
  color: string;
  archived: boolean;
  workspaceId?: string;
};

export type EntryFormValues = {
  title: string;
  description: string;
  type: "task" | "routine";
  workspaceId: string;
  assigneeId: string;
  channelId: string;
  tagIds: string[];
  dueDate: Date | null;
  estimatedDuration: string;
  intervalDays: string;
};

// Raycast dropdowns do not handle an empty value, so the personal space has
// its own id here and becomes null on the way to the API.
export const PERSONAL_SPACE = "personal";
export const NOTADAY_APP_URL = "https://app.notaday.com";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function getApiToken() {
  const { apiToken } = getPreferenceValues<Preferences>();
  return apiToken.trim();
}

export function MissingApiToken() {
  return (
    <Detail
      markdown="## Add your Notaday API token\n\nNotaday needs an API token before Raycast can load your data."
      actions={
        <ActionPanel>
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}

export function apiHeaders(apiToken: string) {
  return {
    Authorization: `Bearer ${apiToken}`,
    Accept: "application/json",
  };
}

export async function parseEntriesResponse(response: Response): Promise<Entry[]> {
  if (!response.ok) {
    throw new ApiError(await getErrorMessage(response), response.status);
  }

  const result = (await response.json()) as unknown;

  if (!Array.isArray(result)) {
    throw new Error("The Notaday API returned an unexpected response.");
  }

  return result as Entry[];
}

export async function parseEntryResponse(response: Response): Promise<Entry> {
  if (!response.ok) {
    throw new ApiError(await getErrorMessage(response), response.status);
  }

  return (await response.json()) as Entry;
}

export async function parseJsonResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new ApiError(await getErrorMessage(response), response.status);
  }

  return (await response.json()) as T;
}

export async function parseSpacesResponse(response: Response): Promise<Space[]> {
  const result = await parseJsonResponse<unknown>(response);
  return Array.isArray(result) ? (result as Space[]) : [];
}

export function spaceName(spaces: Space[], workspaceId?: string | null) {
  if (!workspaceId) {
    return "Personal";
  }

  return spaces.find((space) => space.id === workspaceId)?.name ?? "Space";
}

export function toApiSpace(workspaceId: string | undefined) {
  return workspaceId && workspaceId !== PERSONAL_SPACE ? workspaceId : null;
}

export function inSpace(item: { workspaceId?: string | null }, workspaceId: string) {
  return (item.workspaceId || PERSONAL_SPACE) === workspaceId;
}

export async function parseChannelsResponse(response: Response): Promise<Channel[]> {
  if (!response.ok) {
    throw new ApiError(await getErrorMessage(response), response.status);
  }

  const result = (await response.json()) as unknown;
  return Array.isArray(result) ? (result as Channel[]) : [];
}

export async function parseTagsResponse(response: Response): Promise<Tag[]> {
  if (!response.ok) {
    throw new ApiError(await getErrorMessage(response), response.status);
  }

  const result = (await response.json()) as unknown;
  return Array.isArray(result) ? (result as Tag[]) : [];
}

export async function createEntry(apiToken: string, values: EntryFormValues) {
  return writeEntry(`${API_BASE_URL}/entries`, "POST", apiToken, values);
}

export async function createChannel(apiToken: string, values: ChannelFormValues) {
  return writeResource<Channel>(`${API_BASE_URL}/channels`, "POST", apiToken, {
    name: values.name.trim(),
    description: values.description.trim(),
    color: normalizeColor(values.color, "#8fd3c7"),
    archived: values.archived,
    workspaceId: toApiSpace(values.workspaceId),
  });
}

export async function updateChannel(apiToken: string, id: string, values: ChannelFormValues) {
  return writeResource<Channel>(`${API_BASE_URL}/channels/${id}`, "PATCH", apiToken, {
    name: values.name.trim(),
    description: values.description.trim(),
    color: normalizeColor(values.color, "#8fd3c7"),
    archived: values.archived,
  });
}

export async function deleteChannel(apiToken: string, id: string) {
  return deleteResource(apiToken, `${API_BASE_URL}/channels/${id}`);
}

export async function createTag(apiToken: string, values: TagFormValues) {
  return writeResource<Tag>(`${API_BASE_URL}/tags`, "POST", apiToken, {
    name: values.name.trim(),
    color: normalizeColor(values.color, "#8a8a8a"),
    archived: values.archived,
    workspaceId: toApiSpace(values.workspaceId),
  });
}

export async function updateTag(apiToken: string, id: string, values: TagFormValues) {
  return writeResource<Tag>(`${API_BASE_URL}/tags/${id}`, "PATCH", apiToken, {
    name: values.name.trim(),
    color: normalizeColor(values.color, "#8a8a8a"),
    archived: values.archived,
  });
}

export async function deleteTag(apiToken: string, id: string) {
  return deleteResource(apiToken, `${API_BASE_URL}/tags/${id}`);
}

export async function createSpace(apiToken: string, values: SpaceFormValues) {
  return writeResource<Space>(`${API_BASE_URL}/workspaces`, "POST", apiToken, {
    name: values.name.trim(),
    color: normalizeColor(values.color, "#8fd3c7"),
  });
}

export async function updateSpace(apiToken: string, id: string, values: SpaceFormValues) {
  return writeResource<Space>(`${API_BASE_URL}/workspaces/${id}`, "PATCH", apiToken, {
    name: values.name.trim(),
    color: normalizeColor(values.color, "#8fd3c7"),
  });
}

export async function deleteSpace(apiToken: string, id: string) {
  return deleteResource(apiToken, `${API_BASE_URL}/workspaces/${id}`);
}

export async function createSpaceInvite(apiToken: string, spaceId: string, email?: string) {
  return writeResource<SpaceInvite>(`${API_BASE_URL}/workspaces/${spaceId}/invites`, "POST", apiToken, {
    ...(email ? { email: email.trim() } : {}),
  });
}

export async function revokeSpaceInvite(apiToken: string, spaceId: string, inviteId: string) {
  return deleteResource(apiToken, `${API_BASE_URL}/workspaces/${spaceId}/invites/${inviteId}`);
}

export async function removeSpaceMember(apiToken: string, spaceId: string, userId: string) {
  return deleteResource(apiToken, `${API_BASE_URL}/workspaces/${spaceId}/members/${userId}`);
}

export function spaceInviteUrl(token: string) {
  return `${NOTADAY_APP_URL}/join/${token}`;
}

export async function updateEntry(apiToken: string, id: string, values: EntryFormValues) {
  return writeEntry(`${API_BASE_URL}/entries/${id}`, "PATCH", apiToken, values);
}

export async function toggleEntryState({
  apiToken,
  entryId,
  action,
  loadingTitle,
  successTitle,
  onSuccess,
}: {
  apiToken: string;
  entryId: string;
  action: "toggle-complete" | "toggle-backlog";
  loadingTitle: string;
  successTitle: string;
  onSuccess: () => void;
}) {
  const toast = await showToast({ style: Toast.Style.Animated, title: loadingTitle });

  try {
    const response = await fetch(`${API_BASE_URL}/entries/${entryId}/${action}`, {
      method: "PATCH",
      headers: apiHeaders(apiToken),
    });

    if (!response.ok) {
      throw new ApiError(await getErrorMessage(response), response.status);
    }

    toast.style = Toast.Style.Success;
    toast.title = successTitle;
    onSuccess();
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not update entry";
    toast.message = error instanceof Error ? error.message : undefined;
  }
}

export async function getErrorMessage(response: Response) {
  try {
    const body = (await response.json()) as { message?: unknown; error?: unknown };
    const message =
      typeof body.message === "string" ? body.message : typeof body.error === "string" ? body.error : undefined;
    return message ?? `Notaday API request failed with status ${response.status}.`;
  } catch {
    return `Notaday API request failed with status ${response.status}.`;
  }
}

async function writeEntry(url: string, method: "POST" | "PATCH", apiToken: string, values: EntryFormValues) {
  if (!values.title.trim()) {
    throw new Error("Title is required");
  }

  const response = await fetch(url, {
    method,
    headers: {
      ...apiHeaders(apiToken),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      title: values.title.trim(),
      description: values.description.trim(),
      type: values.type,
      workspaceId: toApiSpace(values.workspaceId),
      assigneeId: (toApiSpace(values.workspaceId) && values.assigneeId) || null,
      channelId: values.channelId || null,
      tagIds: values.tagIds,
      dueDate: values.dueDate?.toISOString() ?? null,
      estimatedDuration: parsePositiveInt(values.estimatedDuration),
      ...(values.type === "routine" ? { intervalDays: parsePositiveInt(values.intervalDays) ?? 1 } : {}),
    }),
  });

  if (!response.ok) {
    throw new ApiError(await getErrorMessage(response), response.status);
  }

  return (await response.json()) as Entry;
}

async function writeResource<T>(
  url: string,
  method: "POST" | "PATCH",
  apiToken: string,
  body: Record<string, unknown>,
) {
  if (typeof body.name === "string" && !body.name.trim()) {
    throw new Error("Name is required");
  }

  const response = await fetch(url, {
    method,
    headers: {
      ...apiHeaders(apiToken),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new ApiError(await getErrorMessage(response), response.status);
  }

  return (await response.json()) as T;
}

async function deleteResource(apiToken: string, url: string) {
  const response = await fetch(url, {
    method: "DELETE",
    headers: apiHeaders(apiToken),
  });

  if (!response.ok) {
    throw new ApiError(await getErrorMessage(response), response.status);
  }
}

export function parsePositiveInt(value: string | undefined) {
  const trimmedValue = value?.trim();
  if (!trimmedValue) {
    return null;
  }

  const number = Number(trimmedValue);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function normalizeColor(color: string, fallback: string) {
  const trimmedColor = color.trim();
  return /^#[0-9a-f]{6}$/i.test(trimmedColor) ? trimmedColor : fallback;
}
