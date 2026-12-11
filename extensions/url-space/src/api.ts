import {
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { randomUUID } from "node:crypto";

const API_URL = "https://api.url.space/v1";

type SuccessResponse<T> = { status: "ok"; data: T };

export type Link = {
  id: string;
  title: string;
  description: string;
  url: string;
  favourite: boolean;
  forLater: boolean;
  tags: { id: string; name: string }[];
  collection: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
};

export type NamedItem = { id: string; name: string };

export type Pagination = {
  totalCount: number;
  pageSize: number;
  currentPage: number;
  totalPages: number;
};
type ErrorResponse = { status: "error"; data: string };

export type User = {
  id: string;
  email: string;
  username: string;
  displayName: string;
  isAdmin: boolean;
  isUnlimited: boolean;
  createdAt: string;
  updatedAt: string;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function request<T, Extra = object>(
  path: string,
  init: RequestInit = {},
): Promise<SuccessResponse<T> & Extra> {
  const { apiToken } = getPreferenceValues<Preferences>();

  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
      Authorization: `Bearer ${apiToken}`,
    },
  });

  const body = (await res.json().catch(() => null)) as
    (SuccessResponse<T> & Extra) | ErrorResponse | null;

  if (!res.ok || body?.status !== "ok") {
    const message =
      body?.status === "error"
        ? body.data
        : `Request failed with status ${res.status}`;
    throw new ApiError(message, res.status);
  }

  return body;
}

export async function showApiErrorToast(
  error: unknown,
  title = "Something went wrong",
) {
  if (error instanceof ApiError && error.status === 401) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Invalid API token",
      message: "Update your token in the extension preferences.",
      primaryAction: {
        title: "Open Preferences",
        onAction: () => openExtensionPreferences(),
      },
    });
    return;
  }

  await showFailureToast(error, { title });
}

export async function getMe(): Promise<User> {
  const { data } = await request<User>("/me");
  return data;
}

export function listLinks(params: {
  query?: string;
  page?: number;
  pageSize?: number;
  favourite?: boolean;
  forLater?: boolean;
  tagIds?: string[];
  collectionId?: string;
}) {
  const search = new URLSearchParams();
  if (params.query) search.set("query", params.query);
  if (params.page) search.set("page", String(params.page));
  if (params.pageSize) search.set("pageSize", String(params.pageSize));
  if (params.favourite !== undefined)
    search.set("favourite", String(params.favourite));
  if (params.forLater !== undefined)
    search.set("forLater", String(params.forLater));
  params.tagIds?.forEach((id) => search.append("tagId", id));
  if (params.collectionId) search.set("collectionId", params.collectionId);

  return request<Link[], { pagination: Pagination }>(`/links?${search}`);
}

export async function listTags(): Promise<NamedItem[]> {
  const { data } = await request<NamedItem[]>("/tags");
  return data;
}

export async function listCollections(): Promise<NamedItem[]> {
  const { data } = await request<NamedItem[]>("/collections");
  return data;
}

export type LinkMetadata = { title: string; description: string };

export async function fetchMetadata(url: string): Promise<LinkMetadata> {
  const { data } = await request<LinkMetadata>("/tools/metadata", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
  return data;
}

export async function createCollection(name: string): Promise<NamedItem> {
  const { data } = await request<NamedItem>("/collections", {
    method: "POST",
    body: JSON.stringify({
      name,
      description: "",
      public: false,
      slug: randomUUID(),
    }),
  });
  return data;
}

export type LinkInput = {
  url: string;
  title: string;
  description: string;
  collectionId?: string;
  tags: string[];
  favourite: boolean;
  forLater: boolean;
};

export async function createLink(body: LinkInput): Promise<Link> {
  const { data } = await request<Link>("/links", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return data;
}

export async function updateLink(id: string, body: LinkInput): Promise<Link> {
  const { data } = await request<Link>(`/links/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
  return data;
}

export async function deleteLink(id: string): Promise<void> {
  await request<unknown>(`/links/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function toLinkInput(link: Link): LinkInput {
  return {
    url: link.url,
    title: link.title,
    description: link.description,
    collectionId: link.collection?.id,
    tags: link.tags.map((tag) => tag.name),
    favourite: link.favourite,
    forLater: link.forLater,
  };
}
