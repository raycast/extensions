import type { ManualBot, WebhookTarget } from "./types";
import { parseWebhookTarget } from "./webhook";

export function parseStoredWebhooks(raw: string | undefined): Record<string, WebhookTarget> {
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return {};
  }
  if (!isRecord(parsed)) return {};

  const result: Record<string, WebhookTarget> = {};
  for (const [id, value] of Object.entries(parsed)) {
    if (!id.trim() || !isRecord(value)) continue;
    const url = typeof value.url === "string" ? value.url : "";
    const key = typeof value.key === "string" ? value.key : "";
    const target = parseWebhookTarget(url, key);
    if (target) result[id] = target;
  }
  return result;
}

export function parseStoredManualBots(raw: string | undefined): ManualBot[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const bots: ManualBot[] = [];
  const seen = new Set<string>();
  for (const item of parsed) {
    if (!isRecord(item) || typeof item.id !== "string" || typeof item.name !== "string") continue;
    const id = item.id.trim();
    const name = item.name.trim();
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    bots.push({ id, name });
  }
  return bots;
}

export function configuredWebhookIds(webhooks: Record<string, WebhookTarget>): Set<string> {
  return new Set(Object.keys(webhooks));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
