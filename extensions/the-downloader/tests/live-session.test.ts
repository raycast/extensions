// tests/live-session.test.ts
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DownloadSession, DownloadSnapshot, stagesFor } from "../src/lib/download-session";
import { statusLine } from "../src/lib/download-status";
import { downloadHeroSvg, heroFrameKey } from "../src/lib/charts";
import { formatBitrate, formatScheduled } from "../src/lib/format";
import { jobToast } from "../src/lib/jobs/job-progress";
import { jobSnapshot } from "../src/lib/jobs/client";
import { runningRow } from "../src/lib/jobs/use-running-jobs";
import type { Job } from "../src/lib/jobs/client";

const url = "https://www.youtube.com/@NASA/live";
const live = (phase: "waiting" | "recording" = "recording", startsAt?: number) =>
  new DownloadSession(
    { kind: "video", url, folder: "/out", title: "ISS", live: { phase }, meta: startsAt ? { startsAt } : undefined },
    1000,
  );

describe("a live session", () => {
  it("takes a recording's time, size and bitrate, with no percentage or time left", () => {
    const session = live();
    session.ytdlp({ type: "stream-start" }, 1500);
    session.ytdlp({ type: "recording", bytes: 512_000, seconds: 41.5, bitrate: 1_000_000 }, 2000);
    const s = session.getSnapshot();
    expect(s.stage).toBe("record");
    expect(s.live).toMatchObject({ phase: "recording", seconds: 41.5, bitrate: 1_000_000 });
    expect(s.downloadedBytes).toBe(512_000);
    expect(s.streamBytes).toEqual([512_000]);
    expect(s.percent).toBeUndefined();
    expect(s.eta).toBeUndefined();
    // The chart is in bytes per second.
    expect(s.speedSamples).toEqual([125_000]);
  });
  it("keeps what an event leaves out", () => {
    const session = live();
    session.ytdlp({ type: "recording", bytes: 100, seconds: 5, bitrate: 8000 }, 2000);
    session.ytdlp({ type: "recording", bytes: 200 }, 3000);
    expect(session.getSnapshot().live).toMatchObject({ seconds: 5, bitrate: 8000 });
    expect(session.getSnapshot().downloadedBytes).toBe(200);
  });
  it("waits, then records, then finishes", () => {
    const session = live("waiting");
    expect(session.getSnapshot().live).toMatchObject({ phase: "waiting", wait: true });
    session.ytdlp({ type: "waiting", startsAt: 99_000 }, 2000);
    expect(session.getSnapshot()).toMatchObject({ stage: "wait", live: { phase: "waiting", nextCheckAt: 99_000 } });
    session.ytdlp({ type: "recording", seconds: 1 }, 3000);
    expect(session.getSnapshot()).toMatchObject({ stage: "record", live: { phase: "recording", wait: true } });
    session.ytdlp({ type: "postprocess", step: "merge" }, 4000);
    expect(session.getSnapshot()).toMatchObject({ stage: "process", live: { phase: "finishing" } });
  });
  it("becomes live on its first live event even without being told", () => {
    const session = new DownloadSession({ kind: "video", url, folder: "/out" }, 1000);
    session.ytdlp({ type: "waiting" }, 2000);
    expect(session.getSnapshot().live?.phase).toBe("waiting");
  });
  it("ignores a percentage a live recording should never get", () => {
    const session = live();
    session.ytdlp({ type: "progress", progress: { percent: 50, eta: 10 } }, 2000);
    expect(session.getSnapshot().percent).toBeUndefined();
  });
  it("passes the stop's mode to the handler, a cancel by default", () => {
    const session = live();
    const modes: string[] = [];
    session.onStop((mode) => modes.push(mode));
    session.stop("finish");
    session.stop();
    expect(modes).toEqual(["finish", "cancel"]);
  });
});

describe("a live job's stages", () => {
  it("records, finishes and saves", () => {
    expect(stagesFor("video", 2, { phase: "recording" }).map((s) => s.title)).toEqual([
      "Prepare",
      "Record",
      "Finish",
      "Saved",
    ]);
  });
  it("waits first when it waited", () => {
    expect(stagesFor("audio", 1, { phase: "recording", wait: true }).map((s) => s.key)).toEqual([
      "prepare",
      "wait",
      "record",
      "process",
      "done",
    ]);
  });
  it("leaves other downloads as they are", () => {
    expect(stagesFor("video", 2).map((s) => s.title)).toEqual(["Prepare", "Video", "Audio", "Merge", "Saved"]);
  });
});

describe("formatting a recording", () => {
  it("writes a bitrate in bits", () => {
    expect(formatBitrate(104_800)).toBe("105 kbit/s");
    expect(formatBitrate(4_250_000)).toBe("4.3 Mbit/s");
    expect(formatBitrate(undefined)).toBe("—");
  });
  it("names the day of a scheduled start only when it is not today", () => {
    const now = new Date(2026, 11, 20, 10, 0).getTime();
    const today = new Date(2026, 11, 20, 14, 30).getTime();
    const tomorrow = new Date(2026, 11, 21, 14, 30).getTime();
    expect(formatScheduled(today, now)).toBe(
      new Date(today).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
    );
    expect(formatScheduled(tomorrow, now)).toContain(formatScheduled(today, now));
    expect(formatScheduled(tomorrow, now).length).toBeGreaterThan(formatScheduled(today, now).length);
  });
});

describe("a live job's status line", () => {
  it("says it waits, with the scheduled time when known", () => {
    const now = Date.now();
    expect(statusLine(live("waiting").getSnapshot()).text).toBe("Waiting for the stream to start");
    const at = now + 3_600_000;
    expect(statusLine(live("waiting", at).getSnapshot()).text).toBe(
      `Waiting for the stream to start · ${formatScheduled(at, now)}`,
    );
  });
  it("shows recorded time, size and bitrate", () => {
    const session = live();
    session.ytdlp({ type: "recording", bytes: 512_000_000, seconds: 3723, bitrate: 1_100_000 }, 2000);
    expect(statusLine(session.getSnapshot()).text).toBe("Recording · 1:02:03 · 512 MB · 1.1 Mbit/s");
  });
  it("says it is saving while it finishes", () => {
    const session = live();
    session.ytdlp({ type: "postprocess", step: "other" }, 2000);
    expect(statusLine(session.getSnapshot()).text).toBe("Saving the recording…");
  });
  it("prepares as any download before the tool says anything", () => {
    expect(statusLine(live().getSnapshot()).text).toBe("Preparing…");
  });
});

describe("a live job's hero", () => {
  const recording = () => {
    const session = live();
    session.ytdlp({ type: "recording", bytes: 5_000_000, seconds: 3723, bitrate: 1_000_000 }, 2000);
    session.ytdlp({ type: "recording", bytes: 6_000_000, seconds: 3724, bitrate: 1_000_000 }, 2600);
    return session.getSnapshot();
  };
  it("shows the recorded time and no percentage or time left", () => {
    const svg = downloadHeroSvg(recording(), 5000);
    expect(svg).toContain("1:02:04");
    expect(svg).toContain("Bitrate");
    expect(svg).not.toContain("%");
    expect(svg).not.toContain("Time Left");
  });
  it("says it waits and when the stream is scheduled", () => {
    const svg = downloadHeroSvg(live("waiting", Date.now() + 3_600_000).getSnapshot(), Date.now());
    expect(svg).toContain("Waiting for the stream to start");
    expect(svg).not.toContain("%");
  });
  it("changes its key with the phase and the recorded time", () => {
    const waiting = live("waiting").getSnapshot();
    const rec = recording();
    const finishing: DownloadSnapshot = { ...rec, stage: "process", live: { ...rec.live!, phase: "finishing" } };
    const later: DownloadSnapshot = { ...rec, live: { ...rec.live!, seconds: 3725 } };
    const keys = [waiting, rec, finishing, later].map((s) => heroFrameKey(s, 5000));
    expect(new Set(keys).size).toBe(4);
  });
  it("keeps a download's key as it was", () => {
    const s = new DownloadSession({ kind: "video", url, folder: "/out" }, 1000).getSnapshot();
    expect(heroFrameKey(s, 3500)).toBe("running-prepare-0-0---0-0-2");
  });
});

describe("a live job's toast", () => {
  it("names the phase and what was recorded", () => {
    const session = live();
    session.ytdlp({ type: "recording", bytes: 512_000_000, seconds: 41 }, 2000);
    expect(jobToast(session.getSnapshot())).toEqual({ title: "Recording…", message: "0:00:41 · 512 MB" });
    expect(jobToast(live("waiting").getSnapshot())).toEqual({ title: "Waiting for the stream to start" });
  });
});

function jobIn(dir: string, snapshot: DownloadSnapshot, live?: "waiting" | "recording" | "finishing"): Job {
  return {
    dir,
    spec: {
      kind: "video",
      runId: "r",
      createdAt: 0,
      init: { kind: "video", url, folder: "/out" },
      options: live ? { url, live: {} } : { url },
    } as never,
    state: { snapshot, ...(live ? { live: { phase: live, leftovers: [] } } : {}) } as never,
    claimed: false,
    settled: false,
  };
}

describe("a running job's snapshot", () => {
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "live-session-"));
  it("reads as finishing once the worker finishes it", () => {
    const rec = live();
    rec.ytdlp({ type: "recording", seconds: 9 }, 2000);
    const s = jobSnapshot(jobIn(tmp(), rec.getSnapshot(), "finishing"));
    expect(s).toMatchObject({ stage: "process", live: { phase: "finishing", seconds: 9 } });
  });
  it("reads as finishing while a recovery worker converts a dead recording", () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, "recovering.1"), "{}");
    const rec = live();
    rec.ytdlp({ type: "recording", seconds: 9 }, 2000);
    expect(jobSnapshot(jobIn(dir, rec.getSnapshot(), "recording")).live?.phase).toBe("finishing");
  });
  it("leaves a download's snapshot as the worker wrote it", () => {
    const snapshot = new DownloadSession({ kind: "video", url, folder: "/out" }, 1000).getSnapshot();
    expect(jobSnapshot(jobIn(tmp(), snapshot))).toBe(snapshot);
  });
});

describe("a running job's row", () => {
  it("leads a recording with what it does", () => {
    const session = live();
    session.ytdlp({ type: "recording", bytes: 512_000_000, seconds: 5025 }, 2000);
    expect(runningRow(session.getSnapshot(), "youtube.com")).toEqual({
      title: "Recording · ISS",
      accessory: "1:23:45 · 512 MB",
    });
  });
  it("shows a wait's scheduled time", () => {
    const at = Date.now() + 3_600_000;
    expect(runningRow(live("waiting", at).getSnapshot(), "youtube.com")).toMatchObject({
      title: "Waiting · ISS",
      accessory: formatScheduled(at),
    });
  });
  it("leaves a download's row as it was", () => {
    const session = new DownloadSession({ kind: "video", url, folder: "/out" }, 0);
    session.ytdlp({ type: "progress", progress: { percent: 61.4, speed: 2_000_000 } }, 20);
    expect(runningRow(session.getSnapshot(), "youtube.com")).toMatchObject({
      title: "youtube.com",
      subtitle: "Downloading 61%",
      accessory: "2.00 MB/s",
    });
  });
});

describe("a saved recording's history entry", () => {
  it("takes the recorded length as its duration", async () => {
    const { entryFromSnapshot } = await import("../src/lib/history");
    const session = live();
    session.ytdlp({ type: "recording", bytes: 1000, seconds: 41.7 }, 2000);
    session.succeed({ filePath: "/out/ISS.mp4", title: "Recording Saved" }, 3000);
    expect(entryFromSnapshot(session.getSnapshot(), "id")).toMatchObject({ duration: 41, bytes: 1000 });
  });
});
