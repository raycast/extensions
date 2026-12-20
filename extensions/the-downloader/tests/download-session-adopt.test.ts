import { describe, it, expect } from "vitest";
import { DownloadSession } from "../src/lib/download-session";

const init = { kind: "video" as const, url: "https://e.com/v", folder: "/out" };

describe("DownloadSession.adopt", () => {
  it("takes the worker's snapshot and tells listeners", () => {
    const remote = new DownloadSession(init, 1000);
    remote.ytdlp({ type: "progress", progress: { percent: 40, downloadedBytes: 4, totalBytes: 10 } } as never, 2000);
    const local = new DownloadSession(init, 1000);
    let calls = 0;
    local.subscribe(() => calls++);
    local.adopt(remote.getSnapshot());
    expect(local.getSnapshot().percent).toBe(40);
    expect(calls).toBe(1);
  });
  it("ignores a snapshot once the session has ended", () => {
    const local = new DownloadSession(init, 1000);
    local.fail({ title: "Download Failed" }, 3000);
    const remote = new DownloadSession(init, 1000);
    local.adopt(remote.getSnapshot());
    expect(local.getSnapshot().status).toBe("failed");
  });
});
