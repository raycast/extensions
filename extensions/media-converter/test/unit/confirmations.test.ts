import { it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { confirmation as convert } from "../../src/tools/convert-media";
import { confirmation as merge } from "../../src/tools/merge-media";

it("omits unused GIF target sizes", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gif-preview-"));
  try {
    const inputPath = path.join(dir, "clip.mp4");
    fs.writeFileSync(inputPath, "");
    const preview = JSON.stringify(await convert({ inputPath, outputFileType: ".gif", targetSizeMb: 1 }));
    assert.match(preview, /\.gif/);
    assert.doesNotMatch(preview, /Target Size/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

it("previews the actual conversion directory and independent privacy settings", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "preview-"));
  try {
    const inputPath = path.join(dir, "source.png");
    const outputDir = path.join(dir, "export");
    fs.mkdirSync(outputDir);
    fs.writeFileSync(inputPath, "");
    const result = await convert({
      inputPath,
      outputDir,
      outputFileType: ".jpg",
      removeLocation: true,
      preserveFileDates: false,
    });
    const preview = JSON.stringify(result);
    assert.ok(preview.includes(JSON.stringify(outputDir)));
    assert.match(preview, /Remove Location/);
    assert.match(preview, /Use conversion date/);
    assert.doesNotMatch(preview, /same directory/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

it("lists every merge input in order and resolves the default destination", async () => {
  const paths = ["first.mp4", "middle.mp4", "last.mp4"].map((name) => path.join(os.tmpdir(), name));
  const preview = JSON.stringify(await merge({ inputPaths: paths.join("\n"), outputFileType: ".mp4" }));
  assert.match(preview, /first\.mp4.*middle\.mp4.*last\.mp4/);
  assert.ok(preview.includes(JSON.stringify(path.dirname(paths[0]))));
  assert.match(preview, /merged\.mp4/);
});
