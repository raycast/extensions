import type { WebhookTarget } from "./types";

export type WebhookResult = { ok: true } | { ok: false; kind: "network" } | { ok: false; kind: "http"; status: number };

const WEBHOOK_TIMEOUT_MS = 15_000;

/** Accepts a bare key or the full "Authorization: Bearer …" header Grok Bot copies. */
export function normalizeWebhookKey(input: string): string {
  return input
    .trim()
    .replace(/^authorization:\s*/i, "")
    .replace(/^bearer\s+/i, "")
    .trim();
}

export function parseWebhookTarget(url: string, key: string): WebhookTarget | null {
  const trimmedUrl = url.trim();
  const trimmedKey = normalizeWebhookKey(key);
  if (!trimmedUrl || !trimmedKey) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmedUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  return { url: trimmedUrl, key: trimmedKey };
}

export function webhookFailureMessage(result: Extract<WebhookResult, { ok: false }>): string {
  if (result.kind === "network") {
    return "Couldn't reach the webhook. Check your connection and try again.";
  }
  return `The webhook returned status ${result.status}. Check that the routine is not paused, the key is current, and the hourly limits have not been reached.`;
}

export async function sendWebhook(
  target: WebhookTarget,
  message: string,
  fetchImpl: typeof fetch = fetch
): Promise<WebhookResult> {
  try {
    const response = await fetchImpl(target.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${target.key}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ message }),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
    if (response.status === 200) return { ok: true };
    return { ok: false, kind: "http", status: response.status };
  } catch {
    return { ok: false, kind: "network" };
  }
}
