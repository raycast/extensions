import { afterEach, expect, it, vi } from "vitest";
import {
  createReceiverQueue,
  createVolumeBatch,
} from "../src/lib/volume-batch";

afterEach(() => {
  vi.useRealTimers();
});

it("combines a burst and keeps presses made during the previous write", async () => {
  vi.useFakeTimers();
  const enqueue = createReceiverQueue();
  const seen: number[] = [];
  const batch = createVolumeBatch((take) => {
    void enqueue(async () => {
      seen.push(take());
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
  });
  batch.press(1);
  batch.press(1);
  await vi.advanceTimersByTimeAsync(179);
  expect(seen).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  batch.press(-1);
  await vi.advanceTimersByTimeAsync(200);
  batch.press(-1);
  expect(seen).toEqual([2]);
  await vi.advanceTimersByTimeAsync(400);
  expect(seen).toEqual([2, -2]);
});

it("cancels opposite steps and clears unsubmitted presses on exit", () => {
  vi.useFakeTimers();
  const schedule = vi.fn();
  const batch = createVolumeBatch(schedule);
  batch.press(1);
  batch.press(-1);
  vi.runAllTimers();
  batch.press(1);
  batch.cancel();
  vi.runAllTimers();
  expect(schedule).not.toHaveBeenCalled();
});
