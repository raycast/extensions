import { describe, expect, it } from "vitest";
import { formatTrainingProgress, getTrainingProgressTotal } from "../training-progress";

describe("formatTrainingProgress", () => {
  it("counts position within a standalone training", () => {
    expect(formatTrainingProgress(0, 5)).toBe("1/5");
    expect(formatTrainingProgress(4, 5)).toBe("5/5");
  });

  it("stays on the last word while missed words are retried", () => {
    expect(formatTrainingProgress(7, 5)).toBe("5/5");
  });

  it("continues from the previous batch of a mixed training", () => {
    const progress = { offset: 5, total: 14 };

    expect(formatTrainingProgress(0, 4, progress)).toBe("6/14");
    expect(formatTrainingProgress(6, 4, progress)).toBe("9/14");
  });
});

describe("getTrainingProgressTotal", () => {
  const batches = [
    { offset: 0, items: [1, 2, 3], skipped: false },
    { offset: 3, items: [4, 5], skipped: true },
    { offset: 5, items: [6, 7, 8], skipped: false },
    { offset: 8, items: [9, 10], skipped: true },
  ];
  const isSkipped = (batch: { skipped: boolean }) => batch.skipped;

  it("counts every word when nothing is skipped", () => {
    expect(getTrainingProgressTotal(batches, 0, () => false)).toBe(10);
  });

  it("ends at the last batch that is still shown", () => {
    expect(getTrainingProgressTotal(batches, 0, isSkipped)).toBe(8);
    expect(getTrainingProgressTotal(batches, 2, isSkipped)).toBe(8);
  });

  it("keeps the current batch even when its type is skipped", () => {
    expect(getTrainingProgressTotal(batches, 3, isSkipped)).toBe(10);
  });
});
