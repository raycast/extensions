import { describe, expect, it } from "vitest";
import {
  compactDuration,
  cropToAspect,
  estimateBytes,
  evenFrameTimes,
  formatDuration,
  intervalFrameTimes,
  medianCutPalette,
  parseRatio,
  parseTime,
  splitRanges,
} from "../../src/lib/media/math";
import { exifDate, tokensFromImage, tokensFromMedia } from "../../src/lib/media/rename-metadata";
import { DEFAULT_RULES, planRenames, usesMetadata } from "../../src/lib/rename/plan";

describe("media math", () => {
  it("parses and formats times", () => {
    expect(parseTime("90")).toBe(90);
    expect(parseTime("1:30")).toBe(90);
    expect(parseTime("1:02:03.5")).toBe(3723.5);
    expect(parseTime("1m30s")).toBe(90);
    expect(parseTime("2h")).toBe(7200);
    expect(parseTime("1:75")).toBeUndefined();
    expect(parseTime("abc")).toBeUndefined();
    expect(parseTime("")).toBeUndefined();
    expect(formatDuration(83.4)).toBe("1:23");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(compactDuration(83)).toBe("1m23s");
    expect(compactDuration(0)).toBe("0s");
    expect(compactDuration(3600)).toBe("1h");
  });

  it("picks frames and split ranges", () => {
    expect(evenFrameTimes(10, 2)).toEqual([2.5, 7.5]);
    expect(intervalFrameTimes(5, 2)).toEqual([0, 2, 4]);
    expect(intervalFrameTimes(100, 1, 3)).toHaveLength(3);
    expect(splitRanges(10, { every: 4 })).toEqual([
      [0, 4],
      [4, 8],
      [8, 10],
    ]);
    expect(splitRanges(10, { cuts: [7, 3, 3, 12] })).toEqual([
      [0, 3],
      [3, 7],
      [7, 10],
    ]);
  });

  it("crops to a ratio and parses ratios", () => {
    expect(cropToAspect(200, 100, 1, 1)).toEqual({ width: 100, height: 100, x: 50, y: 0 });
    expect(cropToAspect(100, 200, 16, 9)).toEqual({ width: 100, height: 56, x: 0, y: 72 });
    expect(parseRatio("16:9")).toEqual([16, 9]);
    expect(parseRatio("4x5")).toEqual([4, 5]);
    expect(parseRatio("1.91:1")).toEqual([1.91, 1]);
    expect(parseRatio("0:1")).toBeUndefined();
    expect(parseRatio("wide")).toBeUndefined();
  });

  it("finds a palette and estimates sizes", () => {
    const px = [...Array(30).fill([250, 10, 10]).flat(), ...Array(10).fill([10, 10, 250]).flat()];
    const p = medianCutPalette(px, 2);
    expect(p[0]).toEqual({ hex: "#FA0A0A", share: 0.75 });
    expect(p[1].hex).toBe("#0A0AFA");
    expect(medianCutPalette([], 3)).toEqual([]);
    expect(medianCutPalette([1, 2, 3, 1, 2, 3], 4)).toHaveLength(1);
    expect(estimateBytes(8_000_000, 10)).toBe(10_000_000);
  });
});

describe("rename metadata tokens", () => {
  it("maps photo and media metadata", () => {
    expect(exifDate("2024:05:01 12:30:00")).toBe("2024-05-01");
    expect(exifDate("junk")).toBeUndefined();
    expect(
      tokensFromImage({ path: "/a.jpg", taken: "2024:05:01 10:00:00", width: 4000, height: 3000, model: "X100/V" }),
    ).toEqual({
      taken: "2024-05-01",
      width: "4000",
      height: "3000",
      camera: "X100-V",
    });
    expect(
      tokensFromMedia({
        duration: 83,
        tracks: [{ type: "video", codec: "avc1", width: 1920, height: 1080, fps: 30, bitrate: 1 }],
        metadata: { artist: "Band", albumName: "LP", title: "Song: One" },
        artwork: "",
      }),
    ).toMatchObject({ artist: "Band", album: "LP", title: "Song- One", duration: "1m23s", width: "1920" });
  });

  it("fills tokens in the planner and drops empty ones cleanly", () => {
    const rules = { ...DEFAULT_RULES, template: "{taken} {camera} {name}" };
    expect(usesMetadata(rules.template)).toBe(true);
    expect(usesMetadata("{name} {n}")).toBe(false);
    const plan = planRenames(
      [
        { path: "/p/IMG_1.jpg", isDirectory: false },
        { path: "/p/IMG_2.jpg", isDirectory: false },
      ],
      rules,
      {
        listing: new Map([["/p", ["IMG_1.jpg", "IMG_2.jpg"]]]),
        metadata: new Map([["/p/IMG_1.jpg", { taken: "2024-05-01", camera: "X100V" }]]),
      },
    );
    expect(plan.map((p) => p.newName)).toEqual(["2024-05-01 X100V IMG_1.jpg", "IMG_2.jpg"]);
    expect(plan[1].status).toBe("unchanged");
  });
});
