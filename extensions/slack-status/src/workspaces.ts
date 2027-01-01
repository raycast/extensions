import { LocalStorage } from "@raycast/api";
import { ErrorCode, WebClient } from "@slack/web-api";

export const PRIMARY_WORKSPACE_ID = "primary";

const ADDITIONAL_WORKSPACES_KEY = "additional-workspaces";
const DISABLED_WORKSPACES_KEY = "disabled-workspaces";
const REQUIRED_SCOPE = "users.profile:write";

export const SLACK_APPS_URL = "https://api.slack.com/apps?new_app=1";

export const SLACK_APP_MANIFEST = JSON.stringify(
  {
    display_information: {
      name: "Raycast - Set Slack Status",
    },
    oauth_config: {
      scopes: {
        user: ["emoji:read", "users.profile:write", "users.profile:read", "dnd:write", "dnd:read"],
      },
    },
    settings: {
      org_deploy_enabled: false,
      socket_mode_enabled: false,
      token_rotation_enabled: false,
    },
  },
  null,
  2,
);

// A workspace connected with its own user token, in addition to the primary account.
export type AdditionalWorkspace = {
  teamId: string;
  name: string;
  user: string;
  token: string;
};

const ERROR_MESSAGES: Record<string, string> = {
  invalid_auth: "Invalid token",
  not_authed: "Token is missing",
  account_inactive: "Account is deactivated",
  token_revoked: "Token was revoked",
  token_expired: "Token expired",
  missing_scope: "The Slack app is missing permissions",
  ratelimited: "Rate limit reached. Try again later",
  too_long: "Status text is too long",
  profile_status_set_failed_not_valid_emoji: "Emoji doesn't exist in this workspace",
  profile_status_set_failed_not_emoji_syntax: "Invalid emoji format",
  cannot_update_admin_user: "Slack doesn't allow status changes for this user",
};

export function describeSlackError(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    if (error.code === ErrorCode.RateLimitedError) {
      return ERROR_MESSAGES.ratelimited;
    }
    if (error.code === ErrorCode.PlatformError && "data" in error) {
      const code = String((error.data as { error?: string })?.error ?? "unknown_error");
      return ERROR_MESSAGES[code] ?? code;
    }
  }
  return error instanceof Error ? error.message : String(error);
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await LocalStorage.getItem<string>(key);
  return raw ? (JSON.parse(raw) as T) : fallback;
}

export function loadAdditionalWorkspaces(): Promise<AdditionalWorkspace[]> {
  return readJson<AdditionalWorkspace[]>(ADDITIONAL_WORKSPACES_KEY, []);
}

export async function saveAdditionalWorkspace(workspace: AdditionalWorkspace): Promise<void> {
  const others = (await loadAdditionalWorkspaces()).filter((item) => item.teamId !== workspace.teamId);
  const next = [...others, workspace].sort((a, b) => a.name.localeCompare(b.name));
  await LocalStorage.setItem(ADDITIONAL_WORKSPACES_KEY, JSON.stringify(next));
}

export async function removeAdditionalWorkspace(teamId: string): Promise<void> {
  const next = (await loadAdditionalWorkspaces()).filter((item) => item.teamId !== teamId);
  await LocalStorage.setItem(ADDITIONAL_WORKSPACES_KEY, JSON.stringify(next));
  await setWorkspaceEnabled(teamId, true);

  // Never leave the user without a workspace that gets status updates.
  const disabledIds = await loadDisabledWorkspaceIds();
  const remainingIds = [PRIMARY_WORKSPACE_ID, ...next.map((item) => item.teamId)];
  if (remainingIds.every((id) => disabledIds.includes(id))) {
    await setWorkspaceEnabled(PRIMARY_WORKSPACE_ID, true);
  }
}

export function loadDisabledWorkspaceIds(): Promise<string[]> {
  return readJson<string[]>(DISABLED_WORKSPACES_KEY, []);
}

export async function setWorkspaceEnabled(id: string, enabled: boolean): Promise<void> {
  const others = (await loadDisabledWorkspaceIds()).filter((item) => item !== id);
  const next = enabled ? others : [...others, id];
  await LocalStorage.setItem(DISABLED_WORKSPACES_KEY, JSON.stringify(next));
}

// With only the primary account connected, there is nothing to choose from, so it always receives updates.
export function isWorkspaceEnabled(id: string, disabledIds: string[], additionalCount: number): boolean {
  return additionalCount === 0 || !disabledIds.includes(id);
}

const clients = new Map<string, WebClient>();

export function getClientForToken(token: string): WebClient {
  let client = clients.get(token);
  if (!client) {
    // Fail fast instead of waiting minutes for a retry, so one workspace can't hold up the others.
    client = new WebClient(token, { rejectRateLimitedCalls: true, retryConfig: { retries: 0 } });
    clients.set(token, client);
  }
  return client;
}

export async function verifyToken(rawToken: string, primary: WebClient): Promise<AdditionalWorkspace> {
  const token = rawToken.trim();
  if (!token.startsWith("xoxp-")) {
    throw new Error("Use a User OAuth Token (xoxp-…)");
  }

  let response;
  try {
    response = await getClientForToken(token).auth.test();
  } catch (error) {
    throw new Error(describeSlackError(error));
  }

  const scopes = response.response_metadata?.scopes;
  if (scopes && !scopes.includes(REQUIRED_SCOPE)) {
    throw new Error(`The Slack app is missing the ${REQUIRED_SCOPE} permission`);
  }

  const primaryTeam = await primary.auth.test().catch(() => undefined);
  if (primaryTeam?.team_id && primaryTeam.team_id === response.team_id) {
    throw new Error(`${response.team} is already your main workspace`);
  }

  return {
    teamId: String(response.team_id),
    name: String(response.team),
    user: String(response.user),
    token,
  };
}
