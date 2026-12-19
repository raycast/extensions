// The Clapback Worker's POST /raycast/memes (worker/src/raycast.ts): 5 free batches per install, then a Clapback for
// Raycast license.

import { getPreferenceValues } from "@raycast/api";
import { getInstallId, getLicenseKey } from "./license";

export type Rendered = { templateId: string; name: string; captions: string; jpeg: Buffer };
export type Batch = { memes: Rendered[]; freeLeft: number | null; licensed: boolean };

export type AnalyzeOptions = {
  /** Templates already shown, for "More memes". */
  exclude?: string[];
  /** Captions already shown, so a refresh writes new jokes. */
  avoidCaptions?: string[];
  /** A nudge like "meaner" or "make it about Dan being late". */
  direction?: string;
  /** The screenshot's words (chat-text.ts), so the Worker can search its library for templates that fit. */
  chatText?: string;
};

export class ApiError extends Error {}
/** The free batches are used up, or the subscription ended: `upgradeUrl` is the checkout. */
export class PaywallError extends ApiError {
  constructor(
    message: string,
    readonly upgradeUrl: string,
  ) {
    super(message);
  }
}
/** The license key was refused (unknown, or on too many Macs). */
export class LicenseError extends ApiError {}

export const API_BASE = "https://clapback.meme";

export const prefs = () => getPreferenceValues<Preferences>();

type ErrorBody = { error?: string; limit?: string; upgrade_url?: string };

export async function post<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(API_BASE + path, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "ClapbackRaycast/1", ...headers },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as ErrorBody;
  if (res.status === 402)
    throw new PaywallError(
      data.error || "Upgrade to keep making memes.",
      data.upgrade_url || `${API_BASE}/raycast/upgrade`,
    );
  if (res.status === 403 && (data.limit === "license" || data.limit === "installs"))
    throw new LicenseError(data.error || "That license key was refused.");
  if (!res.ok) throw new ApiError(data.error || `${path} failed (HTTP ${res.status})`);
  return data as T;
}

/** Headers that identify this install, and its license once there is one. */
export async function identity(): Promise<Record<string, string>> {
  const h: Record<string, string> = { "x-install-id": await getInstallId() };
  const key = await getLicenseKey();
  if (key) h["x-license-key"] = key;
  return h;
}

function analyzeFields(image: string, o: AnalyzeOptions) {
  const p = prefs();
  const body: Record<string, unknown> = { image, layout: p.layout === "bar" ? "bar" : "auto" };
  // Callers list the newest round first, so the head keeps what the user saw last.
  if (o.exclude?.length) body.exclude = o.exclude.slice(0, 60);
  if (o.avoidCaptions?.length) body.avoid_captions = o.avoidCaptions.slice(0, 8);
  if (o.direction?.trim()) body.direction = o.direction.trim().slice(0, 200);
  if (o.chatText) body.chat_text = o.chatText.slice(0, 2000);
  return body;
}

/** One batch of memes for a screenshot (base64 JPEG), drawn. */
export async function makeMemes(image: string, o: AnalyzeOptions = {}): Promise<Batch> {
  const p = prefs();
  type Out = {
    memes: { template_id: string; name: string; captions: string; image: string }[];
    free_left: number | null;
    licensed: boolean;
  };
  const data = await post<Out>(
    "/raycast/memes",
    { ...analyzeFields(image, o), font: p.font ?? "auto", watermark: p.watermark ?? false },
    await identity(),
  );
  return {
    memes: data.memes.map((m) => ({
      templateId: m.template_id,
      name: m.name,
      captions: m.captions,
      jpeg: Buffer.from(m.image, "base64"),
    })),
    freeLeft: data.free_left,
    licensed: data.licensed,
  };
}
