import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { cleanImage } from "../src/clean-image.ts";
import { ensureExifTool } from "../src/exiftool.ts";

const config = fileURLToPath(new URL("../assets/generation.config", import.meta.url));
const support = await mkdtemp(join(tmpdir(), "metadata-support-"));
const tools = { exiftool: await ensureExifTool(support), config };
test.after(() => rm(support, { recursive: true, force: true }));

test("reuses the verified ExifTool download", async () => {
  let downloads = 0;
  const before = await stat(tools.exiftool);
  assert.equal(await ensureExifTool(support, () => downloads++), tools.exiftool);
  assert.equal(downloads, 0);
  assert.equal((await stat(tools.exiftool)).mtimeMs, before.mtimeMs);
});
const images = {
  png: "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACAQMAAABIeJ9nAAAAA1BMVEX/pQDKkkGbAAAADElEQVQI12NgYGAAAAAEAAEnNCcKAAAAAElFTkSuQmCC",
  jpg: "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAACAAIDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAAICf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AHhPom3/2Q==",
  webp: "UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoCAAIAAgA0JaACdLoB+AADsAD+72SX/u837eb9vN/w0f/PTNeYP6aAAAA=",
};

function metadata(...args) {
  return execFileSync("/usr/bin/perl", [tools.exiftool, "-config", tools.config, ...args], { encoding: "utf8" });
}

for (const [format, bytes] of Object.entries(images)) {
  test(`cleans ${format} while preserving the original and unrelated metadata`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "metadata-test-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const file = join(dir, `two pixels.${format}`);
    await writeFile(file, Buffer.from(bytes, "base64"));
    const text = "private generation settings ".repeat(25);
    const fields =
      format === "png"
        ? ["-z", ...["Prompt", "Workflow", "Parameters"].map((name) => `-PNG:Generation${name}=${text}`)]
        : ["-EXIF:UserComment=private\nSteps: 20, Sampler: Euler, CFG scale: 7, Seed: 42"];
    metadata("-overwrite_original", ...fields, "-XMP-dc:Creator=Someone", "-XMP-iptcExt:AISystemUsed=Example", file);
    const original = await readFile(file);
    const previous = join(dir, `two pixels-clean.${format}`);
    await writeFile(previous, "previous copy");

    const result = await cleanImage(tools, file);
    assert.equal(result.status, "saved");
    assert.equal(result.path, join(dir, `two pixels-clean 2.${format}`));
    assert.deepEqual(await readFile(file), original);
    assert.equal(await readFile(previous, "utf8"), "previous copy");
    const [remaining] = JSON.parse(
      metadata("-j", "-Creator", "-UserComment", "-Generation*", "-AISystemUsed", result.path),
    );
    assert.deepEqual(remaining, { SourceFile: result.path, Creator: "Someone" });
    assert.equal((await cleanImage(tools, result.path)).status, "unchanged");
    assert.equal((await readdir(dir)).length, 3);
  });
}
