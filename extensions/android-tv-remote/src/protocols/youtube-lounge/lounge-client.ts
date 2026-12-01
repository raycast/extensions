import crypto from "node:crypto";
import { CastV2Client } from "../cast-v2/cast-client";

export interface NormalizedYouTubeTarget {
  kind: "video" | "playlist" | "channel" | "search" | "music";
  videoId?: string;
  listId?: string;
  startSeconds?: number;
  query?: string;
  canonicalHttpsUrl: string;
  vndUri: string;
}

export interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channelTitle: string;
  durationText?: string;
  viewCountText?: string;
  thumbnailUrl?: string;
}

export type LoungeQueueAction = "play_now" | "play_next" | "add_to_queue";

export function parseYouTubeTimestamp(raw: string | null | undefined): number | undefined {
  if (!raw) return undefined;
  const clean = raw.trim();
  if (/^\d+$/.test(clean)) {
    const n = parseInt(clean, 10);
    return n > 0 ? n : undefined;
  }
  const match = clean.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i);
  if (!match) return undefined;
  const h = parseInt(match[1] ?? "0", 10);
  const m = parseInt(match[2] ?? "0", 10);
  const s = parseInt(match[3] ?? "0", 10);
  const total = h * 3600 + m * 60 + s;
  return total > 0 ? total : undefined;
}

export function isLikelyYouTubeUrl(input: string): boolean {
  const s = input.trim().toLowerCase();
  return (
    s.startsWith("vnd.youtube:") ||
    s.includes("youtube.com/") ||
    s.includes("youtu.be/") ||
    s.includes("youtube-nocookie.com/")
  );
}

/**
 * Normalizes any YouTube watch URL, youtu.be shortlink, Shorts URL, Live URL,
 * YouTube Music link, playlist URL, or raw search query into canonical targets.
 */
export function normalizeYouTubeInput(input: string): NormalizedYouTubeTarget {
  const trimmed = input.trim();

  if (!/^https?:\/\//i.test(trimmed) && !/^vnd\.youtube:/i.test(trimmed)) {
    const encoded = encodeURIComponent(trimmed);
    return {
      kind: "search",
      query: trimmed,
      canonicalHttpsUrl: `https://www.youtube.com/results?search_query=${encoded}`,
      vndUri: `vnd.youtube://results?search_query=${encoded}`,
    };
  }

  const normalizedHref = trimmed.replace(/^vnd\.youtube:\/\//i, "https://www.youtube.com/");
  let url: URL;
  try {
    url = new URL(normalizedHref);
  } catch {
    const encoded = encodeURIComponent(trimmed);
    return {
      kind: "search",
      query: trimmed,
      canonicalHttpsUrl: `https://www.youtube.com/results?search_query=${encoded}`,
      vndUri: `vnd.youtube://results?search_query=${encoded}`,
    };
  }

  const host = url.hostname.replace(/^(www\.|m\.)/i, "").toLowerCase();
  const isMusic = host === "music.youtube.com";
  const tParam = url.searchParams.get("t") ?? url.searchParams.get("start") ?? url.hash.replace(/^#t=/, "");
  const startSeconds = parseYouTubeTimestamp(tParam);
  const listId = url.searchParams.get("list") ?? undefined;

  let videoId: string | undefined;
  if (host === "youtu.be") {
    videoId = url.pathname.split("/").filter(Boolean)[0];
  } else if (url.pathname === "/watch") {
    videoId = url.searchParams.get("v") ?? undefined;
  } else {
    const segs = url.pathname.split("/").filter(Boolean);
    if (segs.length >= 2 && ["shorts", "live", "embed", "v"].includes(segs[0])) {
      videoId = segs[1];
    } else if (segs.length === 1 && /^[a-zA-Z0-9_-]{11}$/.test(segs[0])) {
      videoId = segs[0];
    }
  }

  if (videoId) {
    const qs = new URLSearchParams({ v: videoId });
    if (listId) qs.set("list", listId);
    if (startSeconds) qs.set("t", String(startSeconds));
    const base = isMusic ? "https://music.youtube.com" : "https://www.youtube.com";
    return {
      kind: isMusic ? "music" : "video",
      videoId,
      listId,
      startSeconds,
      canonicalHttpsUrl: `${base}/watch?${qs.toString()}`,
      vndUri: startSeconds ? `vnd.youtube://${videoId}?t=${startSeconds}` : `vnd.youtube://${videoId}`,
    };
  }

  if (listId) {
    return {
      kind: "playlist",
      listId,
      canonicalHttpsUrl: `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`,
      vndUri: `vnd.youtube://playlist?list=${encodeURIComponent(listId)}`,
    };
  }

  if (url.pathname === "/results" && url.searchParams.has("search_query")) {
    const q = url.searchParams.get("search_query") ?? "";
    const encoded = encodeURIComponent(q);
    return {
      kind: "search",
      query: q,
      canonicalHttpsUrl: `https://www.youtube.com/results?search_query=${encoded}`,
      vndUri: `vnd.youtube://results?search_query=${encoded}`,
    };
  }

  return {
    kind: "channel",
    canonicalHttpsUrl: url.toString(),
    vndUri: url.toString(),
  };
}

/**
 * Pairs a manual "Link with TV Code" (12-digit code shown in YouTube / SmartTube Settings)
 * and returns the persistent `screenId` + display name.
 */
export async function pairYouTubeTvCode(tvCode: string): Promise<{ screenId: string; screenName?: string }> {
  const cleanCode = tvCode.replace(/[\s-]/g, "");
  if (!/^\d{9,15}$/.test(cleanCode)) {
    throw new Error("Enter the numeric TV Link Code shown in YouTube → Settings → Link with TV code.");
  }

  const res = await fetch(
    `https://www.youtube.com/api/lounge/pairing/get_screen?pairing_code=${encodeURIComponent(cleanCode)}`
  );
  if (!res.ok) {
    throw new Error(`YouTube rejected TV Link Code (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { screen?: { screenId?: string; name?: string } };
  if (!data.screen?.screenId) {
    throw new Error("Invalid or expired YouTube TV Link Code.");
  }
  return {
    screenId: data.screen.screenId,
    screenName: data.screen.name,
  };
}

/**
 * Attempts zero-config discovery of YouTube's `screenId` via DIAL (:8008) first, then CastV2 MDX (:8009).
 */
export async function autoDiscoverYouTubeScreenId(
  tvIp: string,
  castPort = 8009,
  launchIfStopped = true
): Promise<string | undefined> {
  // Path A: Fast DIAL HTTP check (:8008/apps/YouTube)
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 900);
    const dialRes = await fetch(`http://${tvIp}:8008/apps/YouTube`, { signal: controller.signal });
    clearTimeout(t);
    if (dialRes.ok) {
      const xml = await dialRes.text();
      const match = xml.match(/<screenId>([^<]+)<\/screenId>/i);
      if (match?.[1]?.trim()) {
        return match[1].trim();
      }
    }
  } catch {
    // Port 8008 often restricted on newer Google TV builds; proceed to CastV2 MDX
  }

  // Path B: CastV2 MDX (`urn:x-cast:com.google.youtube.mdx`)
  const cast = new CastV2Client(tvIp, castPort);
  try {
    return await cast.discoverYouTubeScreenId(launchIfStopped);
  } catch {
    return undefined;
  } finally {
    cast.disconnect();
  }
}

async function fetchLoungeToken(screenId: string): Promise<string> {
  if (!screenId.trim()) {
    throw new Error("Missing YouTube Lounge screenId.");
  }
  const body = new URLSearchParams({ screen_ids: screenId });
  const res = await fetch("https://www.youtube.com/api/lounge/pairing/get_lounge_token_batch", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!res.ok) {
    throw new Error(`Failed to obtain YouTube Lounge token (HTTP ${res.status})`);
  }
  const json = (await res.json()) as { screens?: Array<{ loungeToken?: string }> };
  const token = json.screens?.[0]?.loungeToken;
  if (!token) {
    throw new Error("YouTube Lounge token expired or screen unlinked.");
  }
  return token;
}

function extractLoungeSessionIds(chunkText: string): { sid?: string; gsessionid?: string } {
  const sidMatch = chunkText.match(/\["c","([^"]+)"/);
  const gsessionMatch = chunkText.match(/\["S","([^"]+)"/);
  return {
    sid: sidMatch?.[1],
    gsessionid: gsessionMatch?.[1],
  };
}

/**
 * Executes a YouTube Lounge MDX command (`setPlaylist`, `addVideo`, `insertVideo`, `seekTo`, etc.)
 * enabling zero-ADB queue management and exact timestamp playback without restarting the TV app.
 */
export async function sendYouTubeLoungeCommand(
  screenId: string,
  command: string,
  params: Record<string, string | number | undefined> = {}
): Promise<void> {
  const loungeToken = await fetchLoungeToken(screenId);
  const clientId = crypto.randomUUID();

  // Step 1: Bind BrowserChannel session
  const bindQs = new URLSearchParams({
    device: "REMOTE_CONTROL",
    id: clientId,
    name: "Raycast",
    app: "youtube-desktop",
    "mdx-version": "3",
    VER: "8",
    CVER: "1",
    RID: "1",
  });

  const bindRes = await fetch(`https://www.youtube.com/api/lounge/bc/bind?${bindQs.toString()}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "X-YouTube-LoungeId-Token": loungeToken,
    },
    body: "count=0",
  });

  if (!bindRes.ok) {
    throw new Error(`YouTube Lounge bind failed (HTTP ${bindRes.status})`);
  }
  const bindText = await bindRes.text();
  const { sid, gsessionid } = extractLoungeSessionIds(bindText);
  if (!sid || !gsessionid) {
    throw new Error("Could not establish YouTube Lounge session (TV app may still be loading).");
  }

  // Step 2: Dispatch command packet
  const cmdQs = new URLSearchParams({
    device: "REMOTE_CONTROL",
    id: clientId,
    name: "Raycast",
    app: "youtube-desktop",
    "mdx-version": "3",
    VER: "8",
    CVER: "1",
    SID: sid,
    gsessionid,
    RID: "2",
    AID: "1",
  });

  const form = new URLSearchParams({
    count: "1",
    ofs: "0",
    req0__sc: command,
  });
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined) {
      form.set(`req0_${k}`, String(v));
    }
  }

  const cmdRes = await fetch(`https://www.youtube.com/api/lounge/bc/bind?${cmdQs.toString()}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "X-YouTube-LoungeId-Token": loungeToken,
    },
    body: form.toString(),
  });

  if (!cmdRes.ok) {
    throw new Error(`YouTube Lounge command '${command}' failed (HTTP ${cmdRes.status})`);
  }
}

export async function dispatchYouTubeQueueAction(
  screenId: string,
  action: LoungeQueueAction,
  videoId: string,
  opts?: { startSeconds?: number; listId?: string }
): Promise<void> {
  if (action === "play_now") {
    await sendYouTubeLoungeCommand(screenId, "setPlaylist", {
      videoId,
      currentTime: opts?.startSeconds ?? 0,
      listId: opts?.listId,
    });
  } else if (action === "play_next") {
    await sendYouTubeLoungeCommand(screenId, "insertVideo", { videoId });
  } else {
    await sendYouTubeLoungeCommand(screenId, "addVideo", { videoId });
  }
}

/**
 * Lightweight zero-API-key YouTube search for interactive queuing inside Raycast.
 */
export async function searchYouTubeVideos(query: string, limit = 15): Promise<YouTubeSearchResult[]> {
  if (!query.trim()) return [];
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query.trim())}&hl=en`;
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
    },
  });
  if (!res.ok) return [];

  const html = await res.text();
  const match = html.match(/var ytInitialData\s*=\s*(\{.+?\});<\/script>/s);
  if (!match?.[1]) return [];

  try {
    const data = JSON.parse(match[1]) as Record<string, unknown>;
    const results: YouTubeSearchResult[] = [];

    const visit = (node: unknown) => {
      if (results.length >= limit || !node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        for (const item of node) visit(item);
        return;
      }
      const obj = node as Record<string, unknown>;
      if (obj.videoRenderer && typeof obj.videoRenderer === "object") {
        const vr = obj.videoRenderer as Record<string, unknown>;
        const videoId = typeof vr.videoId === "string" ? vr.videoId : undefined;
        const titleRuns = ((vr.title as Record<string, unknown> | undefined)?.runs ?? []) as Array<{ text?: string }>;
        const title = titleRuns.map((r) => r.text ?? "").join("");
        const ownerRuns = (((vr.ownerText ?? vr.longBylineText) as Record<string, unknown> | undefined)?.runs ??
          []) as Array<{ text?: string }>;
        const channelTitle = ownerRuns.map((r) => r.text ?? "").join("");
        const durationText =
          ((vr.lengthText as Record<string, unknown> | undefined)?.simpleText as string) ?? undefined;
        const viewCountText =
          ((vr.shortViewCountText as Record<string, unknown> | undefined)?.simpleText as string) ?? undefined;

        if (videoId && title) {
          results.push({
            videoId,
            title,
            channelTitle: channelTitle || "YouTube",
            durationText,
            viewCountText,
            thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
          });
        }
        return;
      }
      for (const val of Object.values(obj)) {
        visit(val);
      }
    };

    visit(data);
    return results;
  } catch {
    return [];
  }
}
