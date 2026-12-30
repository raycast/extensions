import { Buffer } from "node:buffer";

export type Conversation = {
  id: number;
  token: string;
  type: number;
  name: string;
  displayName: string;
  description?: string;
  lastActivity: number;
  isFavorite: boolean;
  unreadMessages?: number;
  readOnly?: number;
  permissions?: number;
  lobbyState?: number;
  participantType: number;
};

type Capabilities = {
  capabilities: { spreed?: { features: string[] } };
};

const CHAT = 128;
const IGNORE_LOBBY = 8;
const MODERATOR_TYPES = new Set([1, 2, 6]); // Owner, moderator, guest moderator

type OcsMeta = {
  status?: string;
  statuscode?: number;
  message?: string;
};

type OcsResponse<T> = {
  ocs?: {
    meta?: OcsMeta;
    data?: T;
  };
};

export class NextcloudError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "NextcloudError";
  }
}

export function normalizeInstanceUrl(value: string): string {
  const input = value.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][\w+.-]*:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    throw new NextcloudError("The Nextcloud instance URL is invalid.");
  }

  if (url.protocol !== "https:") {
    throw new NextcloudError("The Nextcloud instance URL must use HTTPS.");
  }
  if (!url.hostname || url.username || url.password) {
    throw new NextcloudError("Enter a Nextcloud instance URL without embedded credentials.");
  }

  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/+$/, "");
}

async function request<T>(preferences: Preferences.SendMessage, path: string, options: RequestInit): Promise<T> {
  const instanceUrl = normalizeInstanceUrl(preferences.instanceUrl);
  const credentials = Buffer.from(`${preferences.username}:${preferences.appPassword}`, "utf8").toString("base64");
  const response = await fetch(`${instanceUrl}/ocs/v2.php/${path}`, {
    ...options,
    redirect: "error",
    headers: {
      Accept: "application/json",
      Authorization: `Basic ${credentials}`,
      "OCS-APIRequest": "true",
    },
  });
  const body = (await response.json().catch(() => undefined)) as OcsResponse<T> | undefined;
  const meta = body?.ocs?.meta;
  const message = meta?.message?.trim();

  if (!response.ok || meta?.status === "failure" || body?.ocs?.data === undefined) {
    if (response.status === 401) {
      throw new NextcloudError("Authentication failed. Check your username and app password.", response.status);
    }
    if (response.status === 404) {
      throw new NextcloudError("Nextcloud Talk is unavailable, or the conversation no longer exists.", response.status);
    }
    if (response.status === 403) {
      throw new NextcloudError(message || "You do not have permission to perform this action.", response.status);
    }

    throw new NextcloudError(message || `Nextcloud returned HTTP ${response.status}.`, response.status);
  }

  return body.ocs.data;
}

export async function getConversations(
  preferences: Preferences.SendMessage,
  signal?: AbortSignal,
): Promise<Conversation[]> {
  const conversations = await request<Conversation[]>(preferences, "apps/spreed/api/v4/room?includeLastMessage=0", {
    signal,
  });

  // Talk before v15 also returned permissions, but didn't define the chat bit.
  const checkChatPermission =
    conversations.some(({ permissions }) => permissions !== undefined && !(permissions & CHAT)) &&
    (await request<Capabilities>(preferences, "cloud/capabilities", { signal })).capabilities.spreed?.features.includes(
      "chat-permission",
    );

  return conversations
    .filter(({ token, displayName, readOnly, permissions = 0, lobbyState, participantType }) => {
      if (!token || !displayName || readOnly === 1) return false;
      if (checkChatPermission && !(permissions & CHAT)) return false;
      return lobbyState !== 1 || MODERATOR_TYPES.has(participantType) || Boolean(permissions & IGNORE_LOBBY);
    })
    .sort((first, second) => {
      if (first.isFavorite !== second.isFavorite) return first.isFavorite ? -1 : 1;
      return second.lastActivity - first.lastActivity;
    });
}

export async function sendMessage(preferences: Preferences.SendMessage, token: string, message: string): Promise<void> {
  await request(preferences, `apps/spreed/api/v1/chat/${encodeURIComponent(token)}`, {
    method: "POST",
    body: new URLSearchParams({ message }),
  });
}
