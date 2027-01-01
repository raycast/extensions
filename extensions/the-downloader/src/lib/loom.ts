import type { Video } from "../types.js";

// Loom's transcripts. yt-dlp reads a Loom recording but none of its captions, so they are asked for here, the way
// Loom's own player asks: once for the address of the caption file, which is signed and short-lived, and once for the
// file. No login is used: only what anyone with the link can see is found.

const GRAPHQL_URL = "https://www.loom.com/graphql";
const LOOM_ID = /^[\da-f]{32}$/i;
/** Each of the two requests. */
const TIMEOUT_MS = 20_000;
/** A day of speech is about 2 MB of captions. */
const MAX_CAPTION_CHARS = 10_000_000;

const QUERY = `query FetchVideoTranscript($videoId: ID!, $password: String) {
  fetchVideoTranscript(videoId: $videoId, password: $password) {
    __typename
    ... on VideoTranscriptDetails { captions_source_url }
  }
}`;

/** True for a video whose site has transcripts its metadata doesn't list: whether this one has any shows only once it is asked for. */
export function captionsUnlisted(video: Pick<Video, "extractor_key">): boolean {
  return video.extractor_key?.toLowerCase() === "loom";
}

/** Only Loom's own https addresses are read, whatever the answer says. */
function isLoomUrl(value: string): boolean {
  try {
    const { protocol, hostname } = new URL(value);
    return protocol === "https:" && (hostname === "loom.com" || hostname.endsWith(".loom.com"));
  } catch {
    return false;
  }
}

async function ask(
  url: string,
  what: string,
  signal: AbortSignal | undefined,
  init: RequestInit = {},
): Promise<string> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const response = await fetch(url, {
    ...init,
    redirect: "error",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new Error(`Loom answered HTTP ${response.status} for ${what}`);
  return response.text();
}

/**
 * The transcript of the Loom recording `id` as WebVTT; undefined when it has none, or shows none without a login or a
 * password. Rejects when Loom can't be asked.
 */
export async function fetchLoomCaptions(
  id: string,
  { signal }: { signal?: AbortSignal } = {},
): Promise<string | undefined> {
  if (!LOOM_ID.test(id)) return undefined;
  const answer = await ask(GRAPHQL_URL, "the transcript", signal, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      operationName: "FetchVideoTranscript",
      variables: { videoId: id, password: null },
      query: QUERY,
    }),
  });
  const details = (
    JSON.parse(answer) as { data?: { fetchVideoTranscript?: { captions_source_url?: unknown } | null } | null }
  ).data?.fetchVideoTranscript;
  const address = details?.captions_source_url;
  if (typeof address !== "string" || !address) return undefined;
  if (!isLoomUrl(address)) throw new Error("Loom gave an address for the transcript that isn't its own");
  const captions = await ask(address, "the transcript", signal);
  if (captions.length > MAX_CAPTION_CHARS) throw new Error("The transcript is too large to read");
  // A recording without speech has a caption file with no cue in it.
  return vttToSrt(captions) ? captions : undefined;
}

const VTT_TIMES = /^(?:(\d+):)?(\d{2}):(\d{2})\.(\d{3})[ \t]+-->[ \t]+(?:(\d+):)?(\d{2}):(\d{2})\.(\d{3})/;

/** WebVTT as SRT, for the reader every other transcript goes through: the cues alone, numbered, without their settings. */
export function vttToSrt(vtt: string): string {
  const cues: string[] = [];
  for (const block of vtt
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)) {
    const lines = block.split("\n");
    // The line before the times is the cue's own name; a header, note or style block has no times at all.
    const at = lines.findIndex((line) => VTT_TIMES.test(line));
    if (at < 0 || at > 1) continue;
    const t = VTT_TIMES.exec(lines[at]) as RegExpExecArray;
    const text = lines
      .slice(at + 1)
      .join("\n")
      .trim();
    if (!text) continue;
    const time = (h: string | undefined, m: string, s: string, ms: string) =>
      `${(h ?? "0").padStart(2, "0")}:${m}:${s},${ms}`;
    cues.push(`${cues.length + 1}\n${time(t[1], t[2], t[3], t[4])} --> ${time(t[5], t[6], t[7], t[8])}\n${text}\n`);
  }
  return cues.join("\n");
}
