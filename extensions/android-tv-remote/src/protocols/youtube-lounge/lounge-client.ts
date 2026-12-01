export interface NormalizedYouTubeTarget {
  kind: "video" | "playlist" | "channel" | "search" | "music";
  videoId?: string;
  listId?: string;
  startSeconds?: number;
  query?: string;
  canonicalHttpsUrl: string;
  vndUri: string;
}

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
 * Applies or overrides `startSeconds` on an already-normalized YouTube video target,
 * updating both `canonicalHttpsUrl` (`t=<sec>`) and `vndUri` so fallback launchers preserve timestamps.
 */
export function withYouTubeStartSeconds(
  target: NormalizedYouTubeTarget,
  overrideStartSeconds?: number
): NormalizedYouTubeTarget {
  const effectiveStart =
    overrideStartSeconds !== undefined && overrideStartSeconds > 0
      ? Math.floor(overrideStartSeconds)
      : target.startSeconds;

  if (!target.videoId || !effectiveStart || effectiveStart <= 0) {
    return target;
  }

  const qs = new URLSearchParams({ v: target.videoId });
  if (target.listId) qs.set("list", target.listId);
  qs.set("t", String(effectiveStart));
  const base = target.kind === "music" ? "https://music.youtube.com" : "https://www.youtube.com";

  return {
    ...target,
    startSeconds: effectiveStart,
    canonicalHttpsUrl: `${base}/watch?${qs.toString()}`,
    vndUri: `vnd.youtube://${target.videoId}?t=${effectiveStart}`,
  };
}

/**
 * Normalizes any YouTube watch URL, youtu.be shortlink, Shorts URL, Live URL,
 * YouTube Music link, playlist URL, or raw search query into canonical Android TV App Link targets.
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
