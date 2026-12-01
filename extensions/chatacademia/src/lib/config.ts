export const API_ORIGIN = "https://api.chatacademia.com";
export const APP_ORIGIN = "https://app.chatacademia.com";
export const WEBSITE_ORIGIN = "https://www.chatacademia.com";

// Every request of this extension goes to the Raycast route of the
// ChatAcademia MCP server, so usage is attributed to Raycast.
export const MCP_URL = `${API_ORIGIN}/mcp/raycast`;
export const AUTHORIZE_URL = `${API_ORIGIN}/v1/auth/oauth2/authorize`;
export const TOKEN_URL = `${API_ORIGIN}/v1/auth/oauth2/token`;

// Public OAuth client (PKCE, no secret) registered for this extension.
// Next: `${WEBSITE_ORIGIN}/oauth/raycast-client.json` (Client ID Metadata
// Document, so the consent page names the publisher) once the website serves it.
export const OAUTH_CLIENT_ID = "ZWyqBoRfQiTjBbMlPlgLwJNpDrFpwtZF";

export const OAUTH_SCOPES = [
  "offline_access",
  "account.read",
  "account.write",
  "feedback.write",
  "papers.search",
  "papers.read",
  "grants.search",
  "citations.verify",
  "questions.generate",
  "questions.refine",
  "research.plan",
  "research.analyze",
  "writing.assist",
  "grants.analyze",
];

export const CLIENT_NAME = "chatacademia-raycast-extension";
export const CLIENT_VERSION = "1.0.0";
