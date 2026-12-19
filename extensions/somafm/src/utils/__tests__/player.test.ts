import { EventEmitter } from "events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockExec, mockSpawn } = vi.hoisted(() => ({
  mockExec: vi.fn(),
  mockSpawn: vi.fn(),
}));

vi.mock("child_process", () => ({
  default: {
    exec: mockExec,
    spawn: mockSpawn,
  },
  exec: mockExec,
  spawn: mockSpawn,
}));

vi.mock("../storage", () => ({
  addToRecentlyPlayed: vi.fn(),
}));

vi.mock("../playback", () => ({
  stopPlayback: vi.fn(),
  refreshMenuBar: vi.fn(),
}));

import { closeMainWindow, getPreferenceValues, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { spawn } from "child_process";
import { playStation } from "../player";
import { addToRecentlyPlayed } from "../storage";
import { refreshMenuBar, stopPlayback } from "../playback";

const mockStation = {
  id: "groovesalad",
  title: "Groove Salad",
  description: "A nicely chilled plate of ambient/downtempo beats",
  dj: "Rusty Hodge",
  genre: "ambient|electronic",
  image: "https://api.somafm.com/img/groovesalad120.png",
  largeimage: "https://api.somafm.com/logos/256/groovesalad256.png",
  xlimage: "https://api.somafm.com/logos/512/groovesalad512.png",
  twitter: "@SomaFM",
  updated: "1234567890",
  playlists: [{ url: "https://api.somafm.com/groovesalad.pls", format: "mp3", quality: "highest" }],
  listeners: "123",
  lastPlaying: "Some Artist - Some Track",
};

type MockToast = Pick<Toast, "style" | "title" | "message" | "hide">;

function createMockChildProcess() {
  const child = new EventEmitter() as EventEmitter & { unref: ReturnType<typeof vi.fn> };
  child.unref = vi.fn();
  return child;
}

function createMockToast(): MockToast {
  return {
    style: Toast.Style.Animated,
    title: "",
    message: "",
    hide: vi.fn(),
  };
}

describe("playStation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getPreferenceValues).mockReturnValue({ audioPlayer: "browser" });
  });

  it("bounds the Music playlist request and avoids launching a player on timeout", async () => {
    vi.mocked(getPreferenceValues).mockReturnValue({ audioPlayer: "music" });
    vi.mocked(showToast).mockResolvedValue(createMockToast() as Toast);
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      vi.mocked(fetch).mockRejectedValueOnce(new DOMException("Timed out", "TimeoutError"));
      await playStation(mockStation);
      expect(timeout).toHaveBeenCalledWith(5_000);
      expect(fetch).toHaveBeenCalledWith(mockStation.playlists[0].url, { signal: timeout.mock.results[0].value });
      expect(spawn).not.toHaveBeenCalled();
      expect(addToRecentlyPlayed).not.toHaveBeenCalled();
    } finally {
      timeout.mockRestore();
      log.mockRestore();
    }
  });

  it("records recent playback and closes window after spawn", async () => {
    const toast = createMockToast();
    vi.mocked(showToast).mockResolvedValue(toast as Toast);

    const child = createMockChildProcess();
    vi.mocked(spawn).mockReturnValue(child as never);

    const playPromise = playStation(mockStation);
    process.nextTick(() => child.emit("spawn"));

    await playPromise;

    expect(spawn).toHaveBeenCalledWith("open", ["https://api.somafm.com/groovesalad.pls"], { stdio: "ignore" });
    expect(addToRecentlyPlayed).toHaveBeenCalledWith("groovesalad");
    expect(closeMainWindow).toHaveBeenCalled();
    expect(child.unref).toHaveBeenCalled();
    expect(toast.style).toBe(Toast.Style.Success);
    expect(toast.title).toBe("Playing Groove Salad");
  });

  it("stops the current stream before starting the new one, then refreshes the menu bar", async () => {
    const toast = createMockToast();
    vi.mocked(showToast).mockResolvedValue(toast as Toast);

    const child = createMockChildProcess();
    vi.mocked(spawn).mockReturnValue(child as never);

    const playPromise = playStation(mockStation);
    process.nextTick(() => child.emit("spawn"));
    await playPromise;

    const stopOrder = vi.mocked(stopPlayback).mock.invocationCallOrder[0];
    const spawnOrder = vi.mocked(spawn).mock.invocationCallOrder[0];
    const refreshOrder = vi.mocked(refreshMenuBar).mock.invocationCallOrder[0];
    expect(stopOrder).toBeLessThan(spawnOrder);
    expect(refreshOrder).toBeGreaterThan(spawnOrder);
  });

  it("finishes one switch before starting the next when plays overlap", async () => {
    vi.mocked(showToast).mockImplementation(async () => createMockToast() as Toast);
    vi.mocked(spawn).mockImplementation(() => {
      const child = createMockChildProcess();
      process.nextTick(() => child.emit("spawn"));
      return child as never;
    });

    // The first stop is slow, so the second play arrives while the first switch is still running.
    let finishFirstStop: () => void = () => {};
    vi.mocked(stopPlayback)
      .mockImplementationOnce(() => new Promise<number>((resolve) => (finishFirstStop = () => resolve(0))))
      .mockResolvedValueOnce(1);

    const first = playStation(mockStation);
    const second = playStation({ ...mockStation, id: "dronezone", title: "Drone Zone" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(stopPlayback).toHaveBeenCalledTimes(1);

    finishFirstStop();
    await Promise.all([first, second]);

    const stops = vi.mocked(stopPlayback).mock.invocationCallOrder;
    const spawns = vi.mocked(spawn).mock.invocationCallOrder;
    expect(stops).toHaveLength(2);
    expect(spawns).toHaveLength(2);
    expect(stops[0]).toBeLessThan(spawns[0]);
    expect(spawns[0]).toBeLessThan(stops[1]);
    expect(stops[1]).toBeLessThan(spawns[1]);
  });

  it("shows failure toast when spawn errors", async () => {
    const toast = createMockToast();
    vi.mocked(showToast).mockResolvedValue(toast as Toast);

    const child = createMockChildProcess();
    vi.mocked(spawn).mockReturnValue(child as never);

    const playPromise = playStation(mockStation);
    process.nextTick(() => child.emit("error", new Error("spawn failed")));

    await playPromise;

    expect(showFailureToast).toHaveBeenCalledWith("spawn failed", {
      title: "Failed to play Groove Salad",
    });
    expect(addToRecentlyPlayed).not.toHaveBeenCalled();
    expect(closeMainWindow).not.toHaveBeenCalled();
    expect(toast.hide).toHaveBeenCalled();
  });
});
