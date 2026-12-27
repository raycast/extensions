import { OAuthService } from "@raycast/utils";

// Signed in to on the first review request, so the list never asks for Slack.
const slack = OAuthService.slack({ scope: "chat:write" });

const CHANNEL_ID = /^[CG][A-Z0-9]{7,}$/;
// Slack answers these when the stored sign-in no longer works, or was made without the scope.
const SIGN_IN_ERRORS = ["invalid_auth", "token_revoked", "token_expired", "account_inactive", "missing_scope"];
const ERROR_MESSAGES: Record<string, string> = {
  channel_not_found: "Slack can't find the channel. For a private channel, use its ID or link",
  not_in_channel: "Join the channel in Slack first",
  is_archived: "The channel is archived",
  restricted_action: "Your workspace doesn't let you post in this channel",
};

// Accepts a channel ID, a name with or without #, and a link copied from Slack: "https://acme.slack.com/archives/C0123ABCD".
export function toSlackChannel(preference: string): string | undefined {
  const text = preference.trim();
  if (!text) return undefined;
  const linked = text.match(/^https:\/\/[^/]+\/(?:archives|client\/[^/]+)\/([^/?#]+)/)?.[1];
  if (linked) return linked;
  return CHANNEL_ID.test(text) || text.startsWith("#") ? text : `#${text}`;
}

// The pull request's title as a link, e.g. "[ABC-123] Fix the grid".
export function toReviewMessage({ title, url }: { title: string; url: string }): string {
  const label = title.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<${url}|${label}>`;
}

// Posts as the signed-in user.
export async function postToSlack(channel: string, text: string): Promise<void> {
  const token = await slack.authorize();
  const response = await fetch("https://slack.com/api/chat.postMessage", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ channel, text }),
  });
  if (!response.ok) throw new Error(`Slack responded ${response.status}`);
  const { ok, error = "unknown_error" } = (await response.json()) as { ok: boolean; error?: string };
  if (ok) return;
  if (SIGN_IN_ERRORS.includes(error)) {
    await slack.client.removeTokens();
    throw new Error("Your Slack sign-in no longer works. Try again to sign in");
  }
  throw new Error(ERROR_MESSAGES[error] ?? `Slack said: ${error}`);
}
