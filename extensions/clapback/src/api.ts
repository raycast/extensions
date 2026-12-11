// The Clapback Worker. Everyone uses POST /raycast/memes (worker/src/raycast.ts): 5 free batches per install, then a
// Clapback for Raycast license. With the owner's app key in preferences it calls /analyze and /render directly instead.

import { getPreferenceValues } from "@raycast/api";
import { getInstallId, getLicenseKey } from "./license";

type Prefs = { appKey?: string; apiUrl?: string; font?: string; layout?: string; watermark?: boolean };

export type CaptionBox = { x: number; y: number; w: number; h: number; style: string; text: string };
type MemeSpec = {
  template_id: string;
  name: string;
  url: string;
  w: number;
  h: number;
  boxes: CaptionBox[];
  kind?: string;
};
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

export function prefs() {
  const p = getPreferenceValues<Prefs>();
  return {
    ...p,
    appKey: p.appKey?.trim() || "",
    base: (p.apiUrl?.trim() || "https://clapback.meme").replace(/\/+$/, ""),
  };
}

type ErrorBody = { error?: string; limit?: string; upgrade_url?: string };

export async function post<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  const p = prefs();
  const res = await fetch(p.base + path, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "ClapbackRaycast/1", ...headers },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as ErrorBody;
  if (res.status === 401) throw new ApiError("The developer key was refused. Clear it in the extension's preferences.");
  if (res.status === 402)
    throw new PaywallError(
      data.error || "Upgrade to keep making memes.",
      data.upgrade_url || `${p.base}/raycast/upgrade`,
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
  if (o.exclude?.length) body.exclude = o.exclude.slice(-60);
  if (o.avoidCaptions?.length) body.avoid_captions = o.avoidCaptions.slice(-8);
  if (o.direction?.trim()) body.direction = o.direction.trim().slice(0, 200);
  if (o.chatText) body.chat_text = o.chatText.slice(0, 2000);
  return body;
}

/** One batch of memes for a screenshot (base64 JPEG), drawn. */
export async function makeMemes(image: string, o: AnalyzeOptions = {}): Promise<Batch> {
  const p = prefs();
  if (p.appKey) return ownerBatch(image, o);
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

/** The owner's path: /analyze then /render with the app key, no limits. */
async function ownerBatch(image: string, o: AnalyzeOptions): Promise<Batch> {
  const p = prefs();
  const key = { "x-app-key": p.appKey };
  const analyzed = await post<{ memes?: MemeSpec[] }>(
    "/analyze",
    { ...analyzeFields(image, o), count: 8, styles: 2, media: "still" },
    key,
  );
  const specs = (analyzed.memes ?? []).filter((m) => m.kind !== "gif");
  if (!specs.length) return { memes: [], freeLeft: null, licensed: true };
  const drawn = await post<{ memes: { template_id: string; image?: string }[] }>(
    "/render",
    {
      memes: specs.map(({ template_id, url, w, h, boxes, kind }) => ({ template_id, url, w, h, boxes, kind })),
      font: p.font ?? "auto",
      watermark: p.watermark ?? false,
    },
    key,
  );
  const memes = drawn.memes.flatMap((r, i) => {
    const m = specs[i];
    if (!r.image || !m) return [];
    const captions = m.boxes
      .map((b) => b.text.trim())
      .filter(Boolean)
      .join(" / ");
    return [{ templateId: m.template_id, name: m.name, captions, jpeg: Buffer.from(r.image, "base64") }];
  });
  return { memes, freeLeft: null, licensed: true };
}
