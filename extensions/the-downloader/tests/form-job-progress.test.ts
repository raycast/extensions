import { describe, expect, it } from "vitest";
import { DownloadSession, DownloadSnapshot } from "../src/lib/download-session";
import { jobToast } from "../src/lib/jobs/job-progress";
import { paintRecordingSettledElsewhere, recordingControls, savingSnapshot } from "../src/lib/jobs/job-toasts";
import type { Toast } from "@raycast/api";

const snap = (o: Partial<DownloadSnapshot> & Pick<DownloadSnapshot, "kind">): DownloadSnapshot => ({
  ...new DownloadSession({ kind: o.kind, url: "https://e.com/p", folder: "/out" }, 1000).getSnapshot(),
  ...o,
});

describe("jobToast", () => {
  it("shows a gallery's file count", () =>
    expect(jobToast(snap({ kind: "gallery", items: 4 }))).toEqual({ message: "4 files" }));
  it("names the linked-files phase", () =>
    expect(jobToast(snap({ kind: "website", detail: "Linked file 2 of 4: paper.pdf" }))).toEqual({
      title: "Downloading Linked Files",
      message: "Linked file 2 of 4: paper.pdf",
    }));
  it("leaves the toast alone otherwise", () => expect(jobToast(snap({ kind: "transcript" }))).toEqual({}));
});

describe("a command's recording, on Stop and Save", () => {
  const recordingSnap = () => {
    const session = new DownloadSession(
      { kind: "video", url: "https://e.com/live", folder: "/out", live: { phase: "recording" } },
      1000,
    );
    session.ytdlp({ type: "recording", seconds: 12, bytes: 1000 });
    return session;
  };
  const toastLike = () => ({ title: "Recording…", message: undefined, primaryAction: undefined }) as unknown as Toast;

  it("shows at once that it is being saved, and keeps saying so until the worker does", () => {
    const session = recordingSnap();
    const toast = toastLike();
    const adopted: DownloadSnapshot[] = [];
    const controls = recordingControls({
      toast,
      phase: "recording",
      snapshot: session.getSnapshot,
      adopt: (s) => {
        adopted.push(s);
        session.adopt(s);
        toast.title = jobToast(s).title ?? toast.title;
      },
    });
    expect(toast.primaryAction?.title).toBe("Stop and Save");
    controls.stop("finish");
    expect(controls.finish.aborted).toBe(true);
    expect(session.getSnapshot().live?.phase).toBe("finishing");
    expect(toast.title).toBe("Saving the recording…");
    // Nothing left to stop on the toast.
    expect(toast.primaryAction).toBeUndefined();
    // The worker has not caught up: its snapshot still says it records.
    const stale = recordingSnap().getSnapshot();
    controls.onSnapshot(stale);
    expect(session.getSnapshot().live?.phase).toBe("finishing");
    expect(toast.title).toBe("Saving the recording…");
  });

  it("does not claim to save after a discard", () => {
    const session = recordingSnap();
    const toast = toastLike();
    const controls = recordingControls({
      toast,
      phase: "recording",
      snapshot: session.getSnapshot,
      adopt: (s) => session.adopt(s),
    });
    controls.stop("cancel");
    controls.stop("finish");
    expect(session.getSnapshot().live?.phase).toBe("recording");
  });

  it("leaves a wait as it is", () => {
    const s = new DownloadSession(
      { kind: "video", url: "https://e.com/live", folder: "/out", live: { phase: "waiting" } },
      1000,
    ).getSnapshot();
    expect(savingSnapshot(s)).toBe(s);
  });
});

describe("a recording another command settled first", () => {
  const saved = {
    outcome: {
      status: "done" as const,
      title: "Recording Saved",
      message: "ISS.mp4 · 0:00:41",
      filePath: "/out/ISS.mp4",
    },
    finishedAt: 5000,
  };
  it("ends in the recording's words, not a download's", () => {
    const session = new DownloadSession(
      { kind: "video", url: "https://e.com/live", folder: "/out", live: { phase: "recording" } },
      1000,
    );
    const toast = { title: "Recording…" } as unknown as Toast;
    expect(paintRecordingSettledElsewhere(toast, session, saved)).toBe(true);
    expect(toast.title).toBe("Recording Saved");
    expect(toast.message).toBe("ISS.mp4 · 0:00:41");
    expect(session.getSnapshot()).toMatchObject({ status: "done", resultTitle: "Recording Saved" });
  });
  it("leaves a download to its own words", () => {
    const session = new DownloadSession({ kind: "video", url: "https://e.com/v", folder: "/out" }, 1000);
    const toast = { title: "Downloading Video" } as unknown as Toast;
    expect(paintRecordingSettledElsewhere(toast, session, saved)).toBe(false);
    expect(toast.title).toBe("Downloading Video");
  });
});
