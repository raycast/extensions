import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, expect, vi } from "vitest";
import { batchGlobalVolume } from "../src/lib/global-volume";

it("combines independent hotkey launches, ignores stale presses and never repeats a failed write", async () => {
  const dir = await mkdtemp(join(tmpdir(), "denon-volume-"));
  const send = vi.fn(async (_steps: number) => {});
  const press = (step: 1 | -1) =>
    batchGlobalVolume(dir, "receiver", step, send);
  try {
    await mkdir(join(dir, "volume-receiver", "100-up-ABC123"), {
      recursive: true,
    });
    await Promise.all([press(1), press(-1), press(-1), press(-1)]);
    expect(send).toHaveBeenCalledExactlyOnceWith(-2);
    await Promise.all([press(1), press(-1)]);
    expect(send).toHaveBeenCalledTimes(1);
    send.mockRejectedValueOnce(new Error("timeout"));
    await expect(press(1)).rejects.toThrow("timeout");
    await press(-1);
    expect(send).toHaveBeenLastCalledWith(-1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("keeps a second burst while the first write is still in progress", async () => {
  const dir = await mkdtemp(join(tmpdir(), "denon-volume-"));
  const events: string[] = [];
  const send = async (steps: number) => {
    events.push("start " + steps);
    await new Promise((resolve) => setTimeout(resolve, 300));
    events.push("end " + steps);
  };
  const press = (step: 1 | -1) =>
    batchGlobalVolume(dir, "receiver", step, send);
  try {
    const first = press(1);
    await vi.waitFor(() => expect(events).toEqual(["start 1"]));
    await Promise.all([first, press(-1), press(-1)]);
    expect(events).toEqual(["start 1", "end 1", "start -2", "end -2"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
