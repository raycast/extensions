import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

const { mockExecFile } = vi.hoisted(() => ({ mockExecFile: vi.fn() }));

vi.mock("child_process", () => ({
  default: { execFile: mockExecFile },
  execFile: mockExecFile,
}));

import { launchCommand } from "@raycast/api";
import { userInfo } from "os";
import { findStationForStream, parseRunningStreams, refreshMenuBar, stopPlayback } from "../playback";
import { Station } from "../../types/station";

const VLC = "/Applications/VLC.app/Contents/MacOS/VLC";

const psOutput = [
  `  14089 ${VLC} https://api.somafm.com/darkzone256.pls --intf dummy --play-and-exit`,
  `  57958 ${VLC} https://api.somafm.com/synphaera256.pls --intf dummy --play-and-exit`,
  `    312 ${VLC}`, // VLC opened by hand, with its window
  `   4410 ${VLC} https://example.com/other.pls --intf dummy`, // not SomaFM
  `   5120 /usr/bin/curl https://api.somafm.com/darkzone256.pls --intf dummy`, // not VLC
  `      1 /sbin/launchd`,
  ``,
].join("\n");

function respondToPs(...outputs: string[]) {
  const queue = [...outputs];
  mockExecFile.mockImplementation((_cmd: string, _args: string[], callback: (e: Error | null, out: string) => void) => {
    callback(null, queue.length > 1 ? queue.shift()! : queue[0]);
  });
}

describe("parseRunningStreams", () => {
  it("finds only headless VLC processes playing SomaFM", () => {
    expect(parseRunningStreams(psOutput)).toEqual([
      { pid: 14089, streamUrl: "https://api.somafm.com/darkzone256.pls" },
      { pid: 57958, streamUrl: "https://api.somafm.com/synphaera256.pls" },
    ]);
  });

  it("returns nothing for an empty process list", () => {
    expect(parseRunningStreams("")).toEqual([]);
  });
});

describe("stopPlayback", () => {
  let kill: MockInstance<typeof process.kill>;

  beforeEach(() => {
    kill = vi.spyOn(process, "kill").mockImplementation(() => true);
  });

  afterEach(() => {
    kill.mockRestore();
  });

  it("does nothing when nothing is playing", async () => {
    respondToPs(`      1 /sbin/launchd`);
    expect(await stopPlayback()).toBe(0);
    expect(kill).not.toHaveBeenCalled();
  });

  it("terminates every stream and waits for them to exit", async () => {
    respondToPs(psOutput, `      1 /sbin/launchd`);
    expect(await stopPlayback()).toBe(2);
    expect(kill).toHaveBeenCalledWith(14089, "SIGTERM");
    expect(kill).toHaveBeenCalledWith(57958, "SIGTERM");
    expect(kill).not.toHaveBeenCalledWith(312, expect.anything());
    expect(kill).not.toHaveBeenCalledWith(expect.anything(), "SIGKILL");
  });

  it("lists only the current user's processes", async () => {
    respondToPs(`      1 /sbin/launchd`);
    await stopPlayback();
    expect(mockExecFile).toHaveBeenCalledWith(
      "ps",
      ["-x", "-ww", "-U", String(userInfo().uid), "-o", "pid=,command="],
      expect.any(Function),
    );
  });

  it("fails when a stream cannot be signalled, instead of reporting it stopped", async () => {
    respondToPs(psOutput);
    kill.mockImplementation(() => {
      throw Object.assign(new Error("operation not permitted"), { code: "EPERM" });
    });
    await expect(stopPlayback()).rejects.toThrow("operation not permitted");
  });

  it("treats a stream that already exited as stopped", async () => {
    respondToPs(psOutput, `      1 /sbin/launchd`);
    kill.mockImplementation(() => {
      throw Object.assign(new Error("no such process"), { code: "ESRCH" });
    });
    expect(await stopPlayback()).toBe(2);
  });

  it("force-kills a stream that ignores SIGTERM", async () => {
    vi.useFakeTimers();
    try {
      respondToPs(psOutput);
      const stopped = stopPlayback();
      await vi.advanceTimersByTimeAsync(2500);
      expect(await stopped).toBe(2);
      expect(kill).toHaveBeenCalledWith(14089, "SIGKILL");
      expect(kill).toHaveBeenCalledWith(57958, "SIGKILL");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("findStationForStream", () => {
  const station = (id: string, url: string) => ({
    id,
    title: id,
    playlists: [{ url, format: "mp3", quality: "highest" }],
  });
  const stations = [
    station("darkzone", "https://api.somafm.com/darkzone256.pls"),
    station("synphaera", "https://api.somafm.com/synphaera256.pls"),
  ] as unknown as Station[];

  it("matches the stream URL to its station", () => {
    expect(findStationForStream(stations, "https://api.somafm.com/synphaera256.pls")?.id).toBe("synphaera");
  });

  it("returns undefined for an unknown stream", () => {
    expect(findStationForStream(stations, "https://api.somafm.com/gone130.pls")).toBeUndefined();
  });
});

describe("refreshMenuBar", () => {
  it("does not throw when the menu bar command is disabled", async () => {
    vi.mocked(launchCommand).mockRejectedValueOnce(new Error("command disabled"));
    await expect(refreshMenuBar()).resolves.toBeUndefined();
  });
});
