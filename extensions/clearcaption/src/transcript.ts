// ClearCaption API client (same request as the npm package "clearcaption"): runs on Apify, so it is not blocked by YouTube.
const API = "https://api.apify.com/v2/acts/clearcaption~youtube-transcript-translate/run-sync-get-dataset-items";

export type Segment = { text: string; start: number; duration: number };

type RawSeg = { text: string; start: number; dur: number };
type RawItem = {
  videoId?: string;
  input?: string;
  status: string;
  title?: string;
  segments?: RawSeg[];
  translation?: { segments?: RawSeg[] };
};

export type Transcript = { videoId: string; title?: string; segments: Segment[] };

// One video only: channel, playlist and search links would start a run over many videos (each one charged),
// while this command shows a single transcript. Returns the 11-character video ID or throws.
export function videoId(input: string): string {
  const s = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    throw new Error("Paste a link to one YouTube video or its 11-character video ID.");
  }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.split("/")[1] || null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else {
      const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([^/]+)/);
      if (m) id = m[2];
    }
  }
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id))
    throw new Error("Only single videos are supported: paste a video link, not a channel, playlist or search.");
  return id;
}

export async function fetchTranscript(
  video: string,
  token: string,
  translateTo?: string,
  signal?: AbortSignal,
): Promise<Transcript> {
  const id = videoId(video);
  const body: Record<string, unknown> = {
    videos: [`https://www.youtube.com/watch?v=${id}`],
    maxVideosPerSource: 1,
    outputFormats: ["segments"],
    includeTimestamps: true,
  };
  if (translateTo) body.targetLanguage = translateTo;
  const r = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal,
  });
  if (!r.ok) throw new Error(`Apify HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const items = (await r.json()) as RawItem[];
  const it = items[0];
  if (!it) throw new Error("No result");
  if (it.status !== "OK") throw new Error(`No transcript: ${it.status}`);
  if (translateTo && !it.translation?.segments?.length)
    throw new Error(`Translation to "${translateTo}" is unavailable`);
  const raw = (translateTo ? it.translation?.segments : it.segments) || [];
  return {
    videoId: it.videoId || id,
    title: it.title,
    segments: raw.map((s) => ({ text: s.text, start: s.start, duration: s.dur })),
  };
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

export function clock(sec: number): string {
  const s = Math.floor(sec);
  return s >= 3600
    ? `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`
    : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

export function toSrt(segs: Segment[]): string {
  const t = (sec: number) => {
    const ms = Math.round(sec * 1000);
    return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
  };
  return segs.map((s, i) => `${i + 1}\n${t(s.start)} --> ${t(s.start + s.duration)}\n${s.text}\n`).join("\n");
}

export const toText = (segs: Segment[]) => segs.map((s) => s.text).join(" ");
