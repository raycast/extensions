// tests/local-transcript-resume.test.ts
import { describe, it, expect, vi } from "vitest";
import type { Job } from "../src/lib/jobs/client";
import type { JobReservation, TranscriptJobSpec } from "../src/lib/jobs/files";
import { resumeGated, resumeReservation, resumeVerdict } from "../src/lib/jobs/queue-view";
import { resumeOne } from "../src/lib/jobs/queue-ops";

const URL = "https://www.youtube.com/watch?v=abc123";
const reservation: JobReservation = { id: "res-1", bucket: "guest", count: 1 };

/** A transcript order from the form: one that may be made on this Mac carries `local`, its reservation and session. */
function transcript(local: boolean): TranscriptJobSpec {
  return {
    schema: 1,
    runId: "run-1",
    key: "k",
    createdAt: 0,
    init: { kind: "transcript", url: URL, folder: "/out" },
    notify: false,
    kind: "transcript",
    url: URL,
    folder: "/out",
    language: "en",
    tools: { ytdlPath: "y", ffmpegPath: "f", denoPath: "d", forceIpv4: false, idleMs: 1000 },
    ...(local
      ? {
          local: { desertantPath: "/d", maxSeconds: 4 * 3600 },
          reservation,
          youtube: { cookiesFromBrowser: "firefox", session: "guest" as const },
        }
      : {}),
  };
}
const jobOf = (spec: TranscriptJobSpec): Job => ({ dir: "/jobs/run-1", spec, claimed: false, settled: false }) as Job;
const cooldown = async () => ({
  blocked: true as const,
  title: "YouTube Cooldown Active",
  message: "Try again in 20 minutes.",
});

describe("resuming a paused transcript that may be made on this Mac", () => {
  it("is judged by the YouTube cooldown, in the words a video's resume gets", async () => {
    expect(resumeGated(transcript(true))).toBe(true);
    const check = vi.fn(cooldown);
    expect(await resumeVerdict(transcript(true), check)).toEqual({
      ok: false,
      title: "YouTube Cooldown Active",
      message: "Try again in 20 minutes.",
    });
    expect(check).toHaveBeenCalledWith({ url: URL, cookiesFromBrowser: "firefox" });
  });

  it("is refused during a cooldown, holding nothing again and resuming nothing", async () => {
    const renew = vi.fn(async () => undefined);
    const resume = vi.fn(async () => undefined);
    const said = await resumeOne(jobOf(transcript(true)), { checkCooldown: cooldown, renew, resume });
    expect(said).toEqual({ title: "YouTube Cooldown Active", message: "Try again in 20 minutes." });
    expect(renew).not.toHaveBeenCalled();
    expect(resume).not.toHaveBeenCalled();
  });

  it("holds its reservation again before it is resumed outside a cooldown", async () => {
    const calls: string[] = [];
    const renew = vi.fn(async (r: JobReservation) => {
      calls.push(`renew ${r.id}`);
    });
    const resume = vi.fn(async (dir: string) => {
      calls.push(`resume ${dir}`);
    });
    const said = await resumeOne(jobOf(transcript(true)), {
      checkCooldown: async () => ({ blocked: false as const }),
      renew,
      resume,
    });
    expect(said).toBeUndefined();
    expect(renew).toHaveBeenCalledWith(reservation);
    expect(calls).toEqual(["renew res-1", "resume /jobs/run-1"]);
  });

  it("leaves a caption transcript as it was: no cooldown asked, nothing held", async () => {
    expect(resumeGated(transcript(false))).toBe(false);
    expect(resumeReservation(transcript(false))).toBeUndefined();
    const check = vi.fn(cooldown);
    const renew = vi.fn(async () => undefined);
    const said = await resumeOne(jobOf(transcript(false)), { checkCooldown: check, renew, resume: async () => {} });
    expect(said).toBeUndefined();
    expect(check).not.toHaveBeenCalled();
    expect(renew).not.toHaveBeenCalled();
  });
});
