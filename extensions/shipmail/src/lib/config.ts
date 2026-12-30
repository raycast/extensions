export const ORIGIN = "https://shipmail.to";
export const API_RESOURCE = `${ORIGIN}/api/v1`;
export const CLIENT_ID = "shipmail-raycast";
export const AUTHORIZE_ENDPOINT = `${ORIGIN}/api/auth/oauth2/authorize`;
export const TOKEN_ENDPOINT = `${ORIGIN}/api/auth/oauth2/token`;
export const REVOKE_ENDPOINT = `${ORIGIN}/api/auth/oauth2/revoke`;

export const SCOPE = [
  "offline_access",
  "mailboxes:read",
  "messages:read",
  "messages:write",
  "messages:send",
  "drafts:compose",
  "booking_pages:read",
  "calendar:read",
].join(" ");

export type CommandName =
  | "inbox"
  | "search-email"
  | "compose-email"
  | "copy-login-code"
  | "login-codes"
  | "copy-booking-link"
  | "join-next-meeting";
