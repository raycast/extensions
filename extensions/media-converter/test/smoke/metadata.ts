import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { runConversionBatch } from "../../src/utils/convertBatch";
import { convertMedia } from "../../src/utils/converter";
import { findExifTool } from "../../src/utils/imageMetadata";
import type { QualitySettings } from "../../src/types/media";

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "metadata-test-"));
  const quality = { ".jpg": 90 } as unknown as QualitySettings;
  const tool = findExifTool();
  try {
    const files = ["a.png", "b.png"].map((name) => path.join(dir, name));
    const profile = "/System/Library/ColorSync/Profiles/sRGB Profile.icc";
    const expected = tool && fs.existsSync(profile) ? fs.readFileSync(profile) : undefined;
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=green:s=80x80", "-frames:v", "1", files[0]]);
    if (tool) {
      if (expected) execFileSync(tool, ["-overwrite_original", "-ICC_Profile<=" + profile, files[0]]);
      execFileSync(tool, ["-overwrite_original", "-Make=Example", "-GPSLatitude=23", "-GPSLatitudeRef=S", files[0]]);
      assert.match(execFileSync(tool, ["-GPSLatitude", files[0]], { encoding: "utf8" }), /23/);
    } else {
      await assert.rejects(
        convertMedia(files[0], ".jpg", quality, { removeLocation: true, replaceOriginal: true }),
        /Install ExifTool/,
      );
      assert.deepEqual(fs.readdirSync(dir), ["a.png"]);
    }
    fs.copyFileSync(files[0], files[1]);
    files.forEach((file, i) => fs.utimesSync(file, 1000000000 + i, 1000000000 + i));
    const result = await runConversionBatch(files, {
      outputFormat: ".jpg",
      quality,
      stripMetadata: true,
      preserveFileDates: true,
    });
    assert.equal(result.successes.length, 2);
    for (const { input, output } of result.successes) {
      assert.equal(fs.statSync(output).mtimeMs, fs.statSync(input).mtimeMs);
      if (tool) assert.equal(execFileSync(tool, ["-Make", "-GPSLatitude", output], { encoding: "utf8" }), "");
      if (tool && expected) assert.deepEqual(execFileSync(tool, ["-b", "-ICC_Profile", output]), expected);
    }
    if (tool) {
      const output = await convertMedia(files[0], ".jpg", quality, { removeLocation: true, preserveFileDates: false });
      assert.notEqual(fs.statSync(output).mtimeMs, fs.statSync(files[0]).mtimeMs);
      if (expected) assert.deepEqual(execFileSync(tool, ["-b", "-ICC_Profile", output]), expected);
      assert.equal(
        execFileSync(tool, ["-s3", "-Make", "-GPSLatitude", output], { encoding: "utf8" }).trim(),
        "Example",
      );
    }
    console.log("Metadata smoke checks passed", tool ? "with ExifTool" : "without ExifTool");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

void main();
