// tests/live-form.test.ts
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  LIVE_TEXT,
  alreadyRecordingMessage,
  finishTarget,
  liveLimitText,
  liveRefusal,
  liveStatusOf,
  liveStatusText,
  liveStreamFailure,
  liveSubmitTitle,
  maxRecordingSeconds,
  offersFromStart,
  recordingParts,
  recordingSpaceIssue,
  recordingsAtOnce,
  scheduledStart,
  streamFromFailure,
  streamTitle,
} from "../src/lib/live-form";
import { isUpcomingStreamError } from "../src/lib/live";
import { LIVE_MIN_FREE_BYTES, LIVE_WAIT_GIVE_UP_MS, LIVE_WAIT_RANGE_SEC } from "../src/lib/limit-constants";
import { freeBytes } from "../src/lib/destination";
import { LiveStreamError } from "../src/lib/ytdlp";
import { videoJob } from "../src/lib/jobs/video-job";
import { formatScheduled } from "../src/lib/format";

describe("liveStatusOf", () => {
  it("tells a live, an upcoming and a just ended stream from a video", () => {
    expect(liveStatusOf({ live_status: "is_live" })).toBe("live");
    expect(liveStatusOf({ live_status: "is_upcoming" })).toBe("upcoming");
    expect(liveStatusOf({ live_status: "post_live" })).toBe("ended");
    expect(liveStatusOf({ live_status: "was_live" })).toBeUndefined();
    expect(liveStatusOf({ live_status: "not_live" })).toBeUndefined();
    expect(liveStatusOf({ live_status: null })).toBeUndefined();
    expect(liveStatusOf(undefined)).toBeUndefined();
  });
});

describe("offersFromStart", () => {
  it("is offered on YouTube and Twitch only", () => {
    expect(offersFromStart("https://www.youtube.com/@NASA/live")).toBe(true);
    expect(offersFromStart("https://youtu.be/abc")).toBe(true);
    expect(offersFromStart("https://m.youtube.com/watch?v=abc")).toBe(true);
    expect(offersFromStart("https://www.twitch.tv/somechannel")).toBe(true);
    expect(offersFromStart("twitch.tv/somechannel")).toBe(true);
    expect(offersFromStart("https://kick.com/somechannel")).toBe(false);
    expect(offersFromStart("https://vimeo.com/event/1")).toBe(false);
    expect(offersFromStart("https://nottwitch.tv/x")).toBe(false);
  });
});

describe("maxRecordingSeconds", () => {
  it("maps the preference's hours to seconds, and No Limit to none", () => {
    expect(maxRecordingSeconds("1")).toBe(3600);
    expect(maxRecordingSeconds("2")).toBe(7200);
    expect(maxRecordingSeconds("4")).toBe(14400);
    expect(maxRecordingSeconds("8")).toBe(28800);
    expect(maxRecordingSeconds("12")).toBe(43200);
    expect(maxRecordingSeconds("none")).toBeUndefined();
  });
  it("keeps the 4-hour default for a value it can't read", () => {
    expect(maxRecordingSeconds(undefined)).toBe(14400);
    expect(maxRecordingSeconds("")).toBe(14400);
    expect(maxRecordingSeconds("0")).toBe(14400);
    expect(maxRecordingSeconds("abc")).toBe(14400);
  });
});

describe("recordingsAtOnce", () => {
  it("is the preference's number, one by default", () => {
    expect(recordingsAtOnce("1", true)).toBe(1);
    expect(recordingsAtOnce("3", true)).toBe(3);
    expect(recordingsAtOnce("5", true)).toBe(5);
    expect(recordingsAtOnce(undefined, true)).toBe(1);
    expect(recordingsAtOnce("0", true)).toBe(1);
  });
  it("is lifted by Disable Download Limits", () => {
    expect(recordingsAtOnce("1", false)).toBeUndefined();
  });
});

describe("refusals", () => {
  it("names the real number of recordings at once", () => {
    expect(alreadyRecordingMessage(1)).toBe(
      "One recording runs at a time. Change this under Limits: Live Recordings at Once.",
    );
    expect(alreadyRecordingMessage(3)).toBe(
      "3 recordings run at a time. Change this under Limits: Live Recordings at Once.",
    );
  });
  it("refuses a stream that just ended, and a live stream's transcript", () => {
    for (const ft of ["video", "audio", "transcript"]) {
      expect(liveRefusal("ended", ft)).toEqual({
        title: "The stream just ended",
        message: "Its recording isn't ready yet. Try again later.",
      });
    }
    expect(liveRefusal("live", "transcript")).toEqual({ title: "A live stream has no transcript yet" });
    expect(liveRefusal("upcoming", "transcript")).toEqual({ title: "A live stream has no transcript yet" });
    expect(liveRefusal("live", "video")).toBeUndefined();
    expect(liveRefusal("upcoming", "audio")).toBeUndefined();
    expect(liveRefusal("live", "image")).toBeUndefined();
    expect(liveRefusal(undefined, "transcript")).toBeUndefined();
  });
  it("refuses a start below the free-space floor only", () => {
    expect(recordingSpaceIssue(LIVE_MIN_FREE_BYTES - 1)).toBe(
      "Less than 1.00 GB is free in this folder, and a recording keeps growing. Free up space or choose another folder.",
    );
    expect(recordingSpaceIssue(LIVE_MIN_FREE_BYTES)).toBeUndefined();
    expect(recordingSpaceIssue(undefined)).toBeUndefined();
    expect(LIVE_MIN_FREE_BYTES).toBe(1_000_000_000);
  });
  it("has the tool's refusal word for word", () => {
    expect(LIVE_TEXT.toolRefusal).toBe(
      "This is a live stream. A recording has no fixed end, so start it from the Download command.",
    );
  });
});

describe("the form's lines", () => {
  it("names the primary action by whether the stream has started", () => {
    expect(liveSubmitTitle("live")).toBe("Record Live Stream");
    expect(liveSubmitTitle("upcoming")).toBe("Record When It Starts");
  });
  it("says a stream hasn't started, with its scheduled time when known", () => {
    const now = new Date(2026, 11, 20, 10, 0).getTime();
    const at = new Date(2026, 11, 20, 19, 30).getTime();
    expect(liveStatusText("upcoming", at, now)).toBe(
      `This stream hasn't started yet (scheduled for ${formatScheduled(at, now)}). The recording starts when it does.`,
    );
    expect(liveStatusText("upcoming", undefined, now)).toBe(
      "This stream hasn't started yet. The recording starts when it does.",
    );
    expect(liveStatusText("live")).toMatch(/^This stream is live\./);
  });
  it("warns when there is no length limit", () => {
    expect(liveLimitText(undefined)).toBe(
      "No recording limit is set. This records until the stream ends or you stop it, and can fill the disk.",
    );
    expect(liveLimitText(4 * 3600)).toBe(
      "Stops after 4 hours of recording. Change this under Live: Maximum Recording Length.",
    );
    expect(liveLimitText(3600)).toMatch(/^Stops after 1 hour of/);
  });
  it("has the From the Start info word for word", () => {
    expect(LIVE_TEXT.fromStartInfo).toBe(
      "Records from the beginning of the stream, as far back as the site keeps it. With a length limit, that is the first hours of it.",
    );
  });
});

describe("a stream's details", () => {
  it("has a scheduled start only while upcoming", () => {
    expect(scheduledStart({ live_status: "is_upcoming", release_timestamp: 1_800_000_000 })).toBe(1_800_000_000_000);
    expect(scheduledStart({ live_status: "is_upcoming", release_timestamp: null })).toBeUndefined();
    // A live stream's release time is when it started: nothing to wait for.
    expect(scheduledStart({ live_status: "is_live", release_timestamp: 1_797_454_013 })).toBeUndefined();
  });
  it("takes the title without the date yt-dlp adds to a live one", () => {
    expect(
      streamTitle({
        title: "Live Video from the International Space Station (Official NASA Stream) 2026-12-20 07:05",
        fulltitle: "Live Video from the International Space Station (Official NASA Stream)",
      }),
    ).toBe("Live Video from the International Space Station (Official NASA Stream)");
    expect(streamTitle({ title: "Plain", fulltitle: null })).toBe("Plain");
  });
  it("knows YouTube's refusal of a stream that hasn't started", () => {
    expect(isUpcomingStreamError("ERROR: [youtube] abc: This live event will begin in 3 hours.")).toBe(true);
    expect(isUpcomingStreamError("ERROR: [youtube] abc: Premieres in 10 hours")).toBe(true);
    expect(isUpcomingStreamError("ERROR: [youtube] abc: Premiere will begin shortly")).toBe(true);
    expect(isUpcomingStreamError("ERROR: [youtube] abc: Video unavailable")).toBe(false);
    expect(isUpcomingStreamError("Sign in to confirm you're not a bot")).toBe(false);
  });
  it("knows that refusal only as yt-dlp's own error line, not words that merely appear in a failure", () => {
    // As execa reports a failed probe: the command, then yt-dlp's output.
    expect(
      isUpcomingStreamError(
        "Command failed with exit code 1: yt-dlp -J https://youtu.be/x\n\nWARNING: [youtube] x: a warning\nERROR: [youtube] -7rurBIgjgw: This live event will begin in 3 hours.",
      ),
    ).toBe(true);
    expect(isUpcomingStreamError("ERROR: [youtube:tab] abc: Premieres in 2 days")).toBe(true);
    // A title or a path holding the words.
    expect(
      isUpcomingStreamError("ERROR: unable to open for writing: /Users/me/Movies/Premiere in Cannes.mp4.part"),
    ).toBe(false);
    expect(isUpcomingStreamError("ERROR: [download] Premieres in May (abc).mp4 has already been recorded")).toBe(false);
    expect(isUpcomingStreamError("ERROR: [youtube] abc: Video unavailable. Premieres in the Park was removed")).toBe(
      false,
    );
    expect(isUpcomingStreamError("WARNING: [youtube] abc: This live event will begin in 3 hours.")).toBe(false);
    expect(isUpcomingStreamError("Premiere will begin shortly")).toBe(false);
  });
  it("tells a stream from a failed video start", () => {
    expect(streamFromFailure(new LiveStreamError())).toBe("live");
    expect(streamFromFailure(new Error("ERROR: [youtube] abc: This live event will begin in 2 days."))).toBe(
      "upcoming",
    );
    expect(streamFromFailure(new Error("HTTP Error 403"))).toBeUndefined();
    expect(streamFromFailure("nope")).toBeUndefined();
  });
});

describe("recordingParts", () => {
  const startedAt = new Date(2026, 11, 20, 5, 2, 7);
  const base = {
    url: "https://www.youtube.com/@NASA/live",
    folder: "/out",
    audio: false,
    container: "mp4",
    audioFormat: "mp3",
    ffmpegPath: "/bin/ffmpeg",
    title: "ISS",
    startedAt,
  };
  it("records a live stream from now, with the length limit", () => {
    const parts = recordingParts({ ...base, status: "live", maxSeconds: 14400 });
    expect(parts.live).toEqual({ maxSeconds: 14400 });
    expect(parts.phase).toBe("recording");
    expect(parts.outputTemplate).toBe(
      path.join("/out", "%(fulltitle,title).160B (%(id)s) 2026-12-20 05.02.07.%(ext)s"),
    );
    expect(parts.spec).toEqual({
      finish: { ffmpegPath: "/bin/ffmpeg", target: { kind: "video", container: "mp4" }, title: "ISS" },
      minFreeBytes: 1_000_000_000,
      waitGiveUpMs: LIVE_WAIT_GIVE_UP_MS,
    });
  });
  it("waits for an upcoming one, from the start where asked, without a limit on No Limit", () => {
    const parts = recordingParts({ ...base, status: "upcoming", fromStart: true, maxSeconds: undefined });
    expect(parts.live).toEqual({ fromStart: true, wait: { min: 300, max: 3600 } });
    expect(LIVE_WAIT_RANGE_SEC).toEqual({ min: 300, max: 3600 });
    expect(parts.phase).toBe("waiting");
    expect(parts.live).not.toHaveProperty("maxSeconds");
  });
  it("never records from the start where the site can't", () => {
    const parts = recordingParts({ ...base, url: "https://kick.com/x", status: "live", fromStart: true });
    expect(parts.live).toEqual({});
  });
  it("finishes audio into the audio format and video into the container", () => {
    expect(recordingParts({ ...base, status: "live", audio: true, audioFormat: "opus" }).spec.finish.target).toEqual({
      kind: "audio",
      format: "opus",
    });
    expect(finishTarget({ audio: false, container: "webm", audioFormat: "mp3" })).toEqual({
      kind: "video",
      container: "webm",
    });
    expect(finishTarget({ audio: false, container: "avi", audioFormat: "mp3" })).toEqual({
      kind: "video",
      container: "mp4",
    });
  });
  it("makes a job that carries the recording, its phase and its scheduled start to the worker", () => {
    const parts = recordingParts({ ...base, status: "upcoming", maxSeconds: 3600 });
    const job = videoJob({
      init: {
        kind: "video",
        url: base.url,
        folder: "/out",
        title: "ISS",
        live: { phase: parts.phase },
        meta: { startsAt: 1_800_000_000_000 },
      },
      binaryPath: "/bin/yt-dlp",
      options: {
        url: base.url,
        format: "best#mp4",
        outputTemplate: parts.outputTemplate,
        ffmpegPath: "/bin/ffmpeg",
        live: parts.live,
        finishSignal: new AbortController().signal,
      },
      live: parts.spec,
      list: false,
      noun: "video",
      verb: "Download",
      rateCheck: { allowed: true, session: "guest", reservationId: "r" } as never,
      count: 1,
    });
    expect(job.init.live).toEqual({ phase: "waiting" });
    expect(job.init.meta?.startsAt).toBe(1_800_000_000_000);
    expect(job.options.live).toEqual({ wait: { min: 300, max: 3600 }, maxSeconds: 3600 });
    expect(job.live).toEqual(parts.spec);
    expect(job.reservation).toEqual({ id: "r", bucket: "guest", count: 1 });
    expect(JSON.parse(JSON.stringify(job))).toEqual(job);
  });
  it("leaves a video's job without a recording", () => {
    const job = videoJob({
      init: { kind: "video", url: base.url, folder: "/out" },
      binaryPath: "/bin/yt-dlp",
      options: { url: base.url, format: "best#mp4", outputTemplate: "/out/x", ffmpegPath: "/bin/ffmpeg" },
      list: false,
      noun: "video",
      verb: "Download",
      rateCheck: { allowed: true, session: "guest" } as never,
      count: 1,
    });
    expect(job).not.toHaveProperty("live");
    expect(job.init).not.toHaveProperty("live");
  });
});

describe("freeBytes", () => {
  it("reads the free space of a folder, or of the nearest one that exists", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "free-bytes-"));
    const here = await freeBytes(dir);
    expect(here).toBeGreaterThan(0);
    expect(await freeBytes(path.join(dir, "not", "yet"))).toBeGreaterThan(0);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("a download that failed on a live stream", () => {
  const skipped = new LiveStreamError().message;
  it("offers recording for a single video the form did not know was live", () => {
    expect(liveStreamFailure({ message: skipped, skipped: true, list: false })).toEqual({
      title: "This is a live stream",
      message: `Wait for its details to load, then choose ${LIVE_TEXT.recordAction}.`,
    });
  });
  it("does not offer it for a playlist, which is never recorded", () => {
    expect(liveStreamFailure({ message: skipped, skipped: true, list: true })).toEqual({
      title: "Live streams are not supported",
      message: "Try again once the stream has ended.",
    });
  });
});
