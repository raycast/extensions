/** Canonical MCP endpoint. OAuth metadata is discovered from this resource. */
export const MCP_ENDPOINT = "https://mcp.promethee.io/mcp";

export const MCP_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26"] as const;

/** Static Raycast web redirect. The word Extension is part of the URL, not a placeholder. */
export const RAYCAST_WEB_REDIRECT = "https://raycast.com/redirect?packageName=Extension";

/** Alternate Raycast redirect for providers that reject query strings. */
export const RAYCAST_PATH_REDIRECT = "https://raycast.com/redirect/extension";

export const CLIENT_STORAGE_KEY = "promethee.oauth.public-client";

export const DEFAULT_SCOPES = ["openid", "profile", "email", "offline_access"] as const;

export const DOWNLOAD_URL = "https://www.promethee.io";

export const TASK_TEXT_MAX = 500;
export const PROJECT_NAME_MAX = 80;
export const NOTE_TEXT_MAX = 4000;
export const CLIENT_REQUEST_ID_MAX = 128;
