// tests/local-transcript-core.test.ts
import { describe, it, expect } from "vitest";
import {
  DESERTANT_INSTALL_COMMAND,
  LOCAL_TRANSCRIPT_NOTE,
  LONGEST_PREFERENCE,
  MODEL_DOWNLOAD_MS,
  NO_SPEECH_MESSAGE,
  TRANSCRIBE_BASE_MS,
  audioFailureMessage,
  buildConvertArgs,
  buildDesertantArgs,
  buildLocalAudioArgs,
  desertantFailure,
  infoJsonOf,
  localAudioFormat,
  localCapReason,
  localFailureTitle,
  localMaxSeconds,
  localStageText,
  localTranscriptPlan,
  localTranscriptPlatform,
  localTranscriptText,
  parseModelInfo,
  transcribeLimitMs,
  withoutPaths,
} from "../src/lib/local-transcript";
import { SITE_BLOCK_MESSAGE } from "../src/lib/site-block";
import { hasCaptions, probedFiletypes } from "../src/lib/filetype";
import { describeJobOutcome, downloadsCounted } from "../src/lib/job-outcome";
import { DownloadSession } from "../src/lib/download-session";
import type { JobResult, TranscriptJobSpec } from "../src/lib/jobs/files";
import { transcriptJob } from "../src/lib/jobs/other-jobs";
import type { Video } from "../src/types";

const video = (o: Partial<Video> = {}): Video =>
  ({
    title: "Talk",
    duration: 600,
    formats: [{ format_id: "251", vcodec: "none", acodec: "opus", ext: "webm" }],
    ...o,
  }) as Video;

describe("the preferences and the platform", () => {
  it("reads the cap in hours, No Limit as none, and anything else as the default of 4 hours", () => {
    expect(localMaxSeconds("1")).toBe(3600);
    expect(localMaxSeconds("8")).toBe(8 * 3600);
    expect(localMaxSeconds("none")).toBeUndefined();
    expect(localMaxSeconds(undefined)).toBe(4 * 3600);
    expect(localMaxSeconds("0")).toBe(4 * 3600);
    expect(localMaxSeconds("x")).toBe(4 * 3600);
  });

  it("applies on macOS with Apple Silicon only", () => {
    expect(localTranscriptPlatform("darwin", "arm64")).toBe(true);
    expect(localTranscriptPlatform("darwin", "x64")).toBe(false);
    expect(localTranscriptPlatform("win32", "x64")).toBe(false);
    expect(localTranscriptPlatform("win32", "arm64")).toBe(false);
    expect(localTranscriptPlatform("linux", "arm64")).toBe(false);
  });
});

describe("the cap", () => {
  it("allows a video within it and any video with No Limit", () => {
    expect(localCapReason(3600, 3600)).toBeUndefined();
    expect(localCapReason(99_999, undefined)).toBeUndefined();
    expect(localCapReason(undefined, undefined)).toBeUndefined();
  });

  it("refuses a longer one, naming its length, the cap and the preference", () => {
    const reason = localCapReason(5 * 3600 + 2, 4 * 3600)!;
    expect(reason).toContain("5:00:02");
    expect(reason).toContain("4 hours");
    expect(reason).toContain(LONGEST_PREFERENCE);
  });

  it("refuses a video whose length is unknown while a cap is set", () => {
    for (const duration of [undefined, null, 0, Number.NaN]) {
      expect(localCapReason(duration, 3600)).toContain("its length is unknown");
    }
  });
});

describe("the audio format", () => {
  it("takes the smallest audio of a video with one soundtrack", () => {
    expect(localAudioFormat(video())).toBe("bestaudio/best");
  });

  it("takes the original soundtrack by name where there are dubs, with nothing behind it", () => {
    const dubbed = video({
      language: "en",
      formats: [
        { format_id: "1", vcodec: "none", acodec: "opus", language: "en-US", language_preference: 10 },
        { format_id: "2", vcodec: "none", acodec: "opus", language: "de-DE", language_preference: -1 },
      ] as Video["formats"],
    });
    expect(localAudioFormat(dubbed)).toBe("bestaudio[language=en-US]");
  });

  it("asks for one audio file of one video with the caption path's settings", () => {
    const args = buildLocalAudioArgs({
      url: "https://www.youtube.com/watch?v=abc",
      playlistIndex: 3,
      format: "bestaudio/best",
      outputTemplate: "/jobs/run/local-transcript/audio.%(ext)s",
      ffmpegPath: "/bin/ffmpeg",
      denoPath: "/bin/deno",
      forceIpv4: true,
      cookiesFromBrowser: "firefox",
    });
    expect(args[0]).toBe("--ignore-config");
    expect(args).toEqual(
      expect.arrayContaining(["--no-playlist", "--max-downloads", "--match-filter", "!is_live", "--force-ipv4"]),
    );
    expect(args[args.indexOf("--playlist-items") + 1]).toBe("3");
    expect(args[args.indexOf("--max-downloads") + 1]).toBe("1");
    expect(args[args.indexOf("--format") + 1]).toBe("bestaudio/best");
    expect(args[args.indexOf("--format-sort") + 1]).toBe("lang,+abr,+size,+res");
    expect(args[args.indexOf("--js-runtimes") + 1]).toBe("deno:/bin/deno");
    expect(args[args.indexOf("--cookies-from-browser") + 1]).toBe("firefox");
    expect(args[args.indexOf("-o") + 1]).toBe("/jobs/run/local-transcript/audio.%(ext)s");
    expect(args.at(-1)).toBe("https://www.youtube.com/watch?v=abc");
    // No cookies unless the form's own setting gave them, and the config file only when asked for.
    const plain = buildLocalAudioArgs({ url: "https://x.test/v", format: "f", outputTemplate: "/o", ffmpegPath: "f" });
    expect(plain).not.toContain("--cookies-from-browser");
    expect(plain[plain.indexOf("--playlist-items") + 1]).toBe("1");
    // yt-dlp's configuration file is never read here: no argument can turn it on.
    expect(plain[0]).toBe("--ignore-config");
  });

  it("hands yt-dlp the details read already instead of the link, with the same format, sort and refusals", () => {
    const args = buildLocalAudioArgs({
      url: "https://www.youtube.com/watch?v=abc",
      infoFile: "/jobs/run/local-transcript/info.json",
      format: "bestaudio/best",
      outputTemplate: "/jobs/run/local-transcript/audio.%(ext)s",
      ffmpegPath: "/bin/ffmpeg",
    });
    expect(args.slice(-2)).toEqual(["--load-info-json", "/jobs/run/local-transcript/info.json"]);
    expect(args).not.toContain("https://www.youtube.com/watch?v=abc");
    expect(args[0]).toBe("--ignore-config");
    expect(args[args.indexOf("--max-downloads") + 1]).toBe("1");
    expect(args[args.indexOf("--match-filter") + 1]).toBe("!is_live");
    expect(args[args.indexOf("--format-sort") + 1]).toBe("lang,+abr,+size,+res");
  });

  it("writes an info file only for a whole dump of one video", () => {
    expect(infoJsonOf(video({ extractor: "generic" } as Partial<Video>))).toContain('"extractor":"generic"');
    expect(infoJsonOf(video())).toBeUndefined();
    expect(infoJsonOf(video({ extractor: "youtube", formats: [] } as Partial<Video>))).toBeUndefined();
    expect(infoJsonOf(video({ extractor: "youtube", _type: "playlist" } as Partial<Video>))).toBeUndefined();
  });

  it("counts no live-chat replay as captions", () => {
    expect(hasCaptions({ subtitles: { live_chat: [{}] } })).toBe(false);
    expect(hasCaptions({ automatic_captions: { live_chat: [{}] } })).toBe(false);
    expect(hasCaptions({ subtitles: { live_chat: [{}], de: [{}] } })).toBe(true);
    expect(hasCaptions({ automatic_captions: { "en-orig": [{}] } })).toBe(true);
  });
});

describe("the conversion and the tool", () => {
  it("makes mono 16 kHz AAC with 2 s of silence after it", () => {
    const args = buildConvertArgs("/w/audio.webm", "/w/speech.m4a");
    expect(args[args.indexOf("-i") + 1]).toBe("/w/audio.webm");
    expect(args[args.indexOf("-ac") + 1]).toBe("1");
    expect(args[args.indexOf("-ar") + 1]).toBe("16000");
    expect(args[args.indexOf("-af") + 1]).toBe("apad=pad_dur=2");
    expect(args[args.indexOf("-c:a") + 1]).toBe("aac");
    expect(args).toContain("-nostdin");
    expect(args.at(-1)).toBe("/w/speech.m4a");
  });

  it("runs desertant's speech model with text only", () => {
    expect(buildDesertantArgs("/w/speech.m4a")).toEqual(["voz", "--quiet", "--format", "txt", "/w/speech.m4a"]);
  });

  it("reads whether the model is downloaded", () => {
    expect(parseModelInfo('{"downloaded" : true}')).toBe(true);
    expect(parseModelInfo('{"downloaded": false}')).toBe(false);
    expect(parseModelInfo("{}")).toBeUndefined();
    expect(parseModelInfo("not json")).toBeUndefined();
  });

  it("gives the tool ten minutes, a tenth of the audio's length, and an hour more without the model", () => {
    expect(transcribeLimitMs(600, true)).toBe(TRANSCRIBE_BASE_MS + 60_000);
    expect(transcribeLimitMs(600, false)).toBe(TRANSCRIBE_BASE_MS + 60_000 + MODEL_DOWNLOAD_MS);
    expect(transcribeLimitMs(undefined, undefined)).toBe(TRANSCRIBE_BASE_MS + MODEL_DOWNLOAD_MS);
  });

  it("says what it does at each step, and how the model's state is known", () => {
    expect(localStageText("audio")).toMatch(/downloading the audio/);
    expect(localStageText("transcribe", true)).toBe("Transcribing on this Mac");
    expect(localStageText("transcribe", false)).toMatch(/700 MB, once/);
    expect(localStageText("transcribe", undefined)).toMatch(/first run also downloads/);
  });
});

describe("the text and the words", () => {
  it("starts the file with the note and an empty line, then a sentence per line", () => {
    expect(localTranscriptText("Hello.\n\n  Second one.  \n")).toBe(
      `${LOCAL_TRANSCRIPT_NOTE}\n\nHello.\nSecond one.\n`,
    );
    expect(LOCAL_TRANSCRIPT_NOTE).toBe(
      "[Transcribed on this Mac from the audio, in the language spoken. Not from captions.]",
    );
    expect(localTranscriptText(" \n\n")).toBeUndefined();
  });

  it("names no path in the tool's failure", () => {
    const said = desertantFailure("loading\nError: the model could not read /Users/me/jobs/run/speech.m4a\n", [
      "/Users/me/jobs/run/speech.m4a",
    ]);
    expect(said).toBe("desertant couldn't transcribe the audio: the model could not read the audio");
    expect(withoutPaths("failed at ~/Library/x.bin and/or ./y")).toBe("failed at the audio and/or the audio");
  });

  it("words a refused audio download as a site block and never suggests a login or cookies", () => {
    expect(audioFailureMessage("ERROR: [youtube] abc: Sign in to confirm you’re not a bot. Use --cookies")).toBe(
      SITE_BLOCK_MESSAGE,
    );
    expect(audioFailureMessage("ERROR: HTTP Error 429: Too Many Requests")).toBe(SITE_BLOCK_MESSAGE);
    const login = audioFailureMessage("ERROR: [vimeo] 1: This video requires login. Use --cookies-from-browser");
    const other = audioFailureMessage("ERROR: [x] 1: Requested format is not available. Use --cookies for more");
    for (const text of [login, other]) {
      expect(text).not.toMatch(/cookie|sign in|browser/i);
    }
  });

  it("titles each step's failure", () => {
    expect(localFailureTitle("audio")).toBe("Download Failed");
    expect(localFailureTitle("transcribe")).toBe("Transcription Failed");
    expect(localFailureTitle("convert")).toBe("Transcription Failed");
    expect(localFailureTitle("speech")).toBe("Transcript Unavailable");
    expect(localFailureTitle("cap")).toBe("Transcript Unavailable");
    expect(NO_SPEECH_MESSAGE).toBe("No speech was found in this video.");
  });
});

describe("the form's choice", () => {
  const plan = (o: Partial<Parameters<typeof localTranscriptPlan>[0]> = {}) =>
    localTranscriptPlan({
      on: true,
      video: video(),
      maxSeconds: 4 * 3600,
      desertantPath: "/d",
      desertantFound: true,
      ...o,
    });

  it("is today's caption transcript with the option off, without details, with captions or for a stream", () => {
    expect(plan({ video: video({ subtitles: { live_chat: [{}] } }) })).toMatchObject({ kind: "local" });
    expect(plan({ on: false })).toEqual({ kind: "captions" });
    expect(plan({ video: undefined })).toEqual({ kind: "captions" });
    expect(plan({ video: video({ subtitles: { en: [{}] } }) })).toEqual({ kind: "captions" });
    expect(plan({ video: video({ automatic_captions: { "en-orig": [{}] } }) })).toEqual({ kind: "captions" });
    expect(plan({ video: video({ live_status: "is_live" }) })).toEqual({ kind: "captions" });
    // Neither the cap nor the tool matters then: nothing of it is asked for.
    expect(plan({ on: false, desertantFound: false })).toEqual({ kind: "captions" });
    expect(plan({ video: video({ subtitles: { en: [{}] }, duration: 99_999 }), desertantFound: false })).toEqual({
      kind: "captions",
    });
  });

  it("transcribes a video without captions within the cap when the tool is there", () => {
    expect(plan()).toEqual({ kind: "local", local: { desertantPath: "/d", maxSeconds: 4 * 3600 } });
    expect(plan({ maxSeconds: undefined, video: video({ duration: 0 }) })).toEqual({
      kind: "local",
      local: { desertantPath: "/d", maxSeconds: undefined },
    });
  });

  it("refuses a video over the cap, and says how to install the tool when it is missing", () => {
    const long = plan({ video: video({ duration: 5 * 3600 }) });
    expect(long).toMatchObject({ kind: "refuse", title: "Transcript Unavailable" });
    expect((long as { message: string }).message).toContain(LONGEST_PREFERENCE);
    const missing = plan({ desertantFound: false });
    expect(missing).toMatchObject({ kind: "refuse", title: "desertant Is Not Installed", install: true });
    expect((missing as { message: string }).message).toContain(DESERTANT_INSTALL_COMMAND);
  });
});

describe("the Filetype options", () => {
  const probe = (v: Video) => ({ kind: "media" as const, video: v });

  it("offers no Transcript for a video without captions unless the option is on", () => {
    expect(hasCaptions(video())).toBe(false);
    const off = probedFiletypes("video", probe(video()), "https://www.youtube.com/watch?v=abc");
    expect(off.options).not.toContain("transcript");
    expect(off.unavailable).toContainEqual({ filetype: "transcript", reason: "the video has no captions" });
    const on = probedFiletypes("video", probe(video()), "https://www.youtube.com/watch?v=abc", { maxSeconds: 3600 });
    expect(on.options).toContain("transcript");
  });

  it("names the preference when the video is longer than the cap or of unknown length", () => {
    for (const duration of [7200, 0]) {
      const got = probedFiletypes("video", probe(video({ duration })), "https://www.youtube.com/watch?v=abc", {
        maxSeconds: 3600,
      });
      expect(got.options).not.toContain("transcript");
      const reason = got.unavailable.find((u) => u.filetype === "transcript")?.reason;
      expect(reason).toMatch(/^the video has no captions, and /);
      expect(reason).toContain(LONGEST_PREFERENCE);
    }
  });
});

describe("what a transcript job counts and says", () => {
  const spec = (local: boolean): TranscriptJobSpec => ({
    schema: 1,
    runId: "r",
    key: "k",
    createdAt: 0,
    init: { kind: "transcript", url: "https://www.youtube.com/watch?v=abc", folder: "/out" },
    notify: false,
    kind: "transcript",
    url: "https://www.youtube.com/watch?v=abc",
    folder: "/out",
    language: "en",
    tools: { ytdlPath: "y", ffmpegPath: "f", denoPath: "d", forceIpv4: false, idleMs: 1000 },
    ...(local ? { local: { desertantPath: "/d", maxSeconds: 3600 } } : {}),
  });
  const result = (outcome: JobResult["outcome"], bytes?: number): JobResult => {
    const snapshot = new DownloadSession(spec(true).init, 0).getSnapshot();
    return {
      schema: 1,
      runId: "r",
      finishedAt: 1,
      savedCount: outcome.ok ? 1 : 0,
      outcome,
      snapshot: bytes === undefined ? snapshot : { ...snapshot, downloadedBytes: bytes },
    };
  };
  const ok = (local?: true): JobResult["outcome"] => ({
    ok: true,
    value: { filePath: "/out/Talk.txt", title: "Talk", ...(local ? { local } : {}) },
  });

  it("counts one for a transcript made on this Mac and none for captions", () => {
    expect(downloadsCounted(spec(true), result(ok(true)))).toBe(1);
    expect(downloadsCounted(spec(true), result(ok()))).toBe(0);
    expect(downloadsCounted(spec(false), result(ok()))).toBe(0);
  });

  it("counts a failure or a stop once the audio had begun to arrive, and not before", () => {
    const stopped: JobResult["outcome"] = { ok: false, error: { name: "AbortError", message: "aborted" } };
    expect(downloadsCounted(spec(true), result(stopped, 500))).toBe(1);
    expect(downloadsCounted(spec(true), result(stopped))).toBe(0);
    const refused: JobResult["outcome"] = {
      ok: false,
      error: { name: "LocalTranscriptError", message: SITE_BLOCK_MESSAGE, step: "audio" },
    };
    expect(downloadsCounted(spec(true), result(refused))).toBe(0);
    expect(downloadsCounted(spec(false), result(stopped, 500))).toBe(0);
  });

  it("words each failure of a transcript made on this Mac", () => {
    const said = (
      step: "speech" | "audio" | "transcribe",
      message: string,
      notice?: { title: string; message: string },
    ) =>
      describeJobOutcome(
        spec(true),
        result({ ok: false, error: { name: "LocalTranscriptError", message, step } }),
        notice,
      );
    expect(said("speech", NO_SPEECH_MESSAGE)).toEqual({
      status: "failed",
      title: "Transcript Unavailable",
      message: NO_SPEECH_MESSAGE,
    });
    expect(said("transcribe", "desertant couldn't transcribe the audio.").title).toBe("Transcription Failed");
    expect(said("audio", SITE_BLOCK_MESSAGE).title).toBe("Download Failed");
    expect(
      said("audio", SITE_BLOCK_MESSAGE, { title: "YouTube Rate Limit", message: "Try again in 20 minutes." }),
    ).toEqual({ status: "failed", title: "YouTube Rate Limit", message: "Try again in 20 minutes." });
  });

  it("puts a reservation in the order only for a transcript that may be made on this Mac", () => {
    const init = { kind: "transcript" as const, url: "https://www.youtube.com/watch?v=abc", folder: "/out" };
    const tools = spec(false).tools;
    const rateCheck = { allowed: true as const, session: "guest" as const, reservationId: "res-1", granted: 1 };
    const plain = transcriptJob({ init, language: "en", tools, rateCheck });
    expect(plain).not.toHaveProperty("reservation");
    expect(plain).not.toHaveProperty("local");
    expect(plain).not.toHaveProperty("youtube");
    const local = transcriptJob({ init, language: "en", tools, rateCheck, local: { desertantPath: "/d" } });
    expect(local.reservation).toEqual({ id: "res-1", bucket: "guest", count: 1 });
    expect(local.youtube).toEqual({ cookiesFromBrowser: undefined, session: "guest" });
    expect(local.local).toEqual({ desertantPath: "/d" });
  });
});
