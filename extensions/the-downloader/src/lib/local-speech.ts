import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Cache, environment } from "@raycast/api";
import {
  forceIpv4,
  getDenoPath,
  getffmpegPath,
  getIdleTimeoutMs,
  getytdlPath,
  isValidUrl,
  normalizeUrl,
} from "../utils.js";
import { Video } from "../types.js";
import { resolveBinary } from "./binary.js";
import { probeLogin } from "./config.js";
import { isYouTube } from "./detect.js";
import { localTranscriptMaxSeconds, localTranscriptOn } from "./limits.js";
import { LinkContext, formatTimestamp, hasBody } from "./link-context.js";
import {
  DESERTANT,
  LocalOrder,
  LocalTranscriptError,
  NO_SPEECH_MESSAGE,
  desertantModelReady,
  localStageText,
  localTranscriptEngine,
  thisComputer,
  transcribeWithTimes,
} from "./local-transcript.js";
import {
  isYouTubeRateLimitError,
  recordYouTubeRateLimitHit,
  reserveYouTubeDownload,
  settleYouTubeReservation,
} from "./rate-limit.js";
import { orWithLogin } from "./run.js";
import { runtimeFor } from "./tool-setup.js";
import type { TranscriptSegment } from "./transcript-core.js";
import { installedSpeech, speechRoot } from "./whisper.js";
import { fetchVideoInfo, isLiveStream } from "./ytdlp.js";

// Transcribing on this computer as the commands use it: where its tool is, whether it is ready, and the chat's own
// use of it, which gives a video without captions (and a reel read as a post) the text of what is said in it.

/** Whisper's folder on Windows; undefined where desertant transcribes, or nothing can. */
export function whisperRoot(): string | undefined {
  return localTranscriptEngine() === "whisper" ? speechRoot(environment.supportPath) : undefined;
}

/** The tool that transcribes here, or undefined where none can or desertant isn't installed. */
export function localTool(): LocalOrder | undefined {
  const root = whisperRoot();
  if (root) return { whisperRoot: root };
  if (!localTranscriptEngine()) return undefined;
  const desertantPath = resolveBinary(DESERTANT);
  return fs.existsSync(desertantPath) ? { desertantPath } : undefined;
}

/** Whether Whisper is downloaded, for either kind of PC. */
export function whisperDownloaded(root: string): boolean {
  return !!(installedSpeech(root, false) ?? installedSpeech(root, true));
}

/** What transcribes, in the form's words, with what its first use downloads. */
export function localToolLine(): string {
  const root = whisperRoot();
  if (!root) return "desertant";
  return whisperDownloaded(root)
    ? "Whisper"
    : "Whisper, which is downloaded first, once (0.6 GB, or 1.3 GB with an NVIDIA graphics card)";
}

/** Whether it can start right away, with nothing large to download first. */
async function readyNow(tool: LocalOrder): Promise<boolean> {
  if (tool.whisperRoot) return whisperDownloaded(tool.whisperRoot);
  return !!tool.desertantPath && (await desertantModelReady(tool.desertantPath)) === true;
}

/** The longest video a chat or an AI tool transcribes without being asked: about a minute's work. */
const UNASKED_MAX_SECONDS = 20 * 60;

/** The line in a post's text after which comes what is said in its video. */
export const SPOKEN_HEADING = "What is said in the video:";

const cache = new Cache({ namespace: "spoken-text" });
type Spoken = { segments: TranscriptSegment[]; language?: string };

function remembered(key: string): Spoken | undefined {
  try {
    const raw = cache.get(key);
    return raw ? (JSON.parse(raw) as Spoken) : undefined;
  } catch {
    return undefined;
  }
}

function remember(ctx: LinkContext, spoken: Spoken): LinkContext {
  try {
    cache.set(ctx.key, JSON.stringify(spoken));
  } catch {
    /* cache full or unavailable — it is made again next time */
  }
  return withSpokenText(ctx, spoken);
}

/** Whether what is said in the link's video is missing from what was read of it: no captions, or a post's video. */
export function lacksSpokenText(ctx: LinkContext): boolean {
  if (ctx.spoken) return false;
  if (ctx.kind === "video")
    return !hasBody(ctx) && ctx.noteReason === "none" && !!ctx.video && !isLiveStream(ctx.video);
  return ctx.kind === "post" && !!ctx.hasVideo;
}

/**
 * The link with what is said in its video: a video's transcript, or a post's caption with the transcript after it.
 * Without any segments nobody speaks in it, which is worth knowing too: it isn't looked for again.
 */
export function withSpokenText(ctx: LinkContext, spoken: Spoken): LinkContext {
  if (spoken.segments.length === 0) {
    return { ...ctx, spoken: true, ...(hasBody(ctx) ? {} : { note: NO_SPEECH_MESSAGE }) };
  }
  const made = { ...ctx, spoken: true as const, language: spoken.language ?? ctx.language };
  if (ctx.kind === "video") {
    return { ...made, body: { type: "segments", segments: spoken.segments }, note: undefined, noteReason: undefined };
  }
  const caption = ctx.body.type === "paragraphs" ? ctx.body.paragraphs : [];
  return {
    ...made,
    body: {
      type: "paragraphs",
      paragraphs: [
        ...(caption.length > 0 ? ["The caption:", ...caption] : []),
        SPOKEN_HEADING,
        ...spoken.segments.map((s) => `[${formatTimestamp(s.start)}] ${s.text}`),
      ],
    },
    note: undefined,
    noteReason: undefined,
  };
}

/** The link with the transcript made of it earlier on this computer, if one was. */
export function withRememberedSpeech(ctx: LinkContext): LinkContext {
  const spoken = lacksSpokenText(ctx) ? remembered(ctx.key) : undefined;
  return spoken ? withSpokenText(ctx, spoken) : ctx;
}

/**
 * The link with what is said in its video, transcribed on this computer: one audio download from the site, counted
 * in YouTube's hour like any other. `maxSeconds`: the longest video taken. `login`: ask as the person, for a link
 * they opened themselves.
 */
export async function addSpokenText(
  ctx: LinkContext,
  o: { signal: AbortSignal; onStatus?: (text: string) => void; maxSeconds?: number; login: boolean },
): Promise<LinkContext> {
  const tool = localTool();
  if (!tool) throw new Error("Nothing on this computer can transcribe it.");
  const url =
    ctx.kind === "video" && ctx.video?.webpage_url && isValidUrl(ctx.video.webpage_url)
      ? normalizeUrl(ctx.video.webpage_url)
      : ctx.url;
  const ytdlPath = getytdlPath();
  const denoPath = runtimeFor(url, getDenoPath());
  const login = o.login ? probeLogin(url) : {};
  let cookiesFromBrowser = login.cookiesFromBrowser;
  // A post was read by gallery-dl: yt-dlp is asked whether it can take its video, and how long it is.
  const video: Video =
    ctx.video ??
    (await orWithLogin(login, (cookies) => {
      cookiesFromBrowser = cookies;
      return fetchVideoInfo(ytdlPath, url, forceIpv4, denoPath, {
        signal: o.signal,
        cookiesFromBrowser: cookies,
        timeoutMs: getIdleTimeoutMs(),
      });
    }));
  const slot = await reserveYouTubeDownload({ url, cookiesFromBrowser, count: 1, video });
  if (!slot.allowed) throw new Error(`${slot.title}. ${slot.message}`);
  let downloaded = 0;
  const engine = tool.whisperRoot ? "whisper" : "desertant";
  try {
    const said = await transcribeWithTimes(
      {
        ytdlPath,
        ffmpegPath: getffmpegPath(),
        denoPath,
        forceIpv4,
        idleMs: getIdleTimeoutMs(),
        desertantPath: tool.desertantPath,
        whisperRoot: tool.whisperRoot,
      },
      {
        url,
        video,
        workDir: path.join(environment.supportPath, "chat-audio", randomUUID()),
        maxSeconds: o.maxSeconds,
        cookiesFromBrowser,
        signal: o.signal,
        onSpawn: () => undefined,
        onStage: (stage, modelReady, progress) => {
          if (stage === "convert") downloaded = 1;
          o.onStatus?.(localStageText(stage, modelReady, engine, progress));
        },
      },
    );
    // desertant gives no times: its text is one passage from the start.
    const segments = said.segments ?? [{ start: 0, text: said.text.split("\n\n").slice(1).join("\n\n").trim() }];
    return remember(ctx, { segments, language: said.language });
  } catch (error) {
    if (error instanceof LocalTranscriptError && error.message === NO_SPEECH_MESSAGE) {
      return remember(ctx, { segments: [] });
    }
    if (
      error instanceof LocalTranscriptError &&
      error.step === "audio" &&
      isYouTube(url) &&
      isYouTubeRateLimitError(error)
    ) {
      await recordYouTubeRateLimitHit({ url, cookiesFromBrowser, video, error }).catch(() => undefined);
    }
    throw error;
  } finally {
    await settleYouTubeReservation({ reservationId: slot.reservationId, actualCount: downloaded }).catch(
      () => undefined,
    );
  }
}

/**
 * Whether the link's video is transcribed without being asked for: with the preference on, when nothing has to be
 * downloaded for it first, and for a short one.
 */
export async function transcribesUnasked(ctx: LinkContext): Promise<boolean> {
  if (!localTranscriptOn() || !lacksSpokenText(ctx)) return false;
  const max = unaskedMaxSeconds();
  if (ctx.video && !(ctx.video.duration > 0 && ctx.video.duration <= max)) return false;
  const tool = localTool();
  return !!tool && (await readyNow(tool));
}

export function unaskedMaxSeconds(): number {
  return Math.min(UNASKED_MAX_SECONDS, localTranscriptMaxSeconds() ?? Infinity);
}

/** What the action that asks for it is called. */
export function transcribeTitle(): string {
  return `Transcribe the Audio on ${thisComputer() === "this PC" ? "This PC" : "This Mac"}`;
}
