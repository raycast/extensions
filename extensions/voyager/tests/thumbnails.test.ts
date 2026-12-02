import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { readTextPreview, renderGridImage, renderThumbnail } from "../src/lib/voyager/preview.ts";

const makeDirectory = promisify(mkdtemp);
const run = promisify(execFile);

test(
  "Grid uses full tile Finder icons for folders and HTML files",
  { skip: process.platform !== "darwin" },
  async (t) => {
    const directory = await makeDirectory(join(tmpdir(), "voyager-grid-icon-test-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const html = join(directory, "blank.html");
    writeFileSync(html, "<!doctype html><title>Blank</title>");

    for (const [path, iconOnly] of [
      [directory, true],
      [html, false],
    ] as const) {
      const image = await renderGridImage(path, 384, iconOnly);
      assert.ok(image);
      assert.match(image, /^data:image\/png;base64,/);
      const bytes = Buffer.from(image.split(",")[1], "base64");
      assert.equal(bytes.readUInt32BE(16), 384);
      assert.equal(bytes.readUInt32BE(20), 384);
      assert.ok(bytes.length <= 256 * 1024);
      if (path === html) assert.equal(image, await renderGridImage(path, 384, true));
    }
  },
);

function pngChunk(type: string, data: Buffer): Buffer {
  const payload = Buffer.concat([Buffer.from(type), data]);
  const chunk = Buffer.alloc(payload.length + 8);
  chunk.writeUInt32BE(data.length);
  payload.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(payload), payload.length + 4);
  return chunk;
}

function writeDensePng(path: string, alpha: boolean) {
  const size = 512;
  const rowSize = size * (alpha ? 4 : 3);
  const scanlines = Buffer.alloc(size * (rowSize + 1));
  const pixels = randomBytes(size * rowSize);
  for (let row = 0; row < size; row += 1) {
    pixels.copy(scanlines, row * (rowSize + 1) + 1, row * rowSize, (row + 1) * rowSize);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = alpha ? 6 : 2;
  writeFileSync(
    path,
    Buffer.concat([
      Buffer.from("89504e470d0a1a0a", "hex"),
      pngChunk("IHDR", header),
      pngChunk("IDAT", deflateSync(scanlines)),
      pngChunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

test("reads only a bounded UTF-8 text prefix and rejects non-regular or symlink inputs", async (t) => {
  const directory = await makeDirectory(join(tmpdir(), "voyager-preview-test-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  const file = join(directory, "note.txt");
  const link = join(directory, "link.txt");
  const content = "a".repeat(64 * 1024 - 1);
  writeFileSync(file, content + "한");
  symlinkSync(file, link);
  assert.deepEqual(await readTextPreview(file), { text: content, truncated: true });
  assert.equal(await readTextPreview(link), undefined);
  assert.equal(await readTextPreview(directory), undefined);
  assert.equal(await readTextPreview(join(directory, "missing")), undefined);
  writeFileSync(file, Buffer.from([0, 1, 2]));
  assert.equal(await readTextPreview(file), undefined);
});

test(
  "generates a thumbnail for a local image without a Voyager connection",
  { skip: process.platform !== "darwin" },
  async (t) => {
    const directory = await makeDirectory(join(tmpdir(), "voyager-preview-test-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const image = join(directory, "report%20copy.svg");
    writeFileSync(
      image,
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#c63"/></svg>',
    );
    const thumbnail = await renderThumbnail(image, 40);
    assert.match(thumbnail ?? "", /^data:image\/png;base64,iVBOR/);
    assert.equal(await renderThumbnail(join(directory, "missing"), 40), null);
  },
);

test(
  "keeps oversized Grid thumbnails within budget without losing transparency",
  { skip: process.platform !== "darwin" },
  async (t) => {
    const directory = await makeDirectory(join(tmpdir(), "voyager-grid-thumbnail-test-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));

    for (const alpha of [false, true]) {
      const image = join(directory, alpha ? "transparent.png" : "opaque.png");
      writeDensePng(image, alpha);
      assert.equal(await renderThumbnail(image, 512), null);

      const thumbnail = await renderThumbnail(image, 512, { compact: true });
      assert.ok(thumbnail);
      const [mime, encoded] = thumbnail.split(",");
      assert.equal(mime, alpha ? "data:image/png;base64" : "data:image/jpeg;base64");
      const bytes = Buffer.from(encoded, "base64");
      assert.ok(bytes.length > 0 && bytes.length <= 256 * 1024);
      const output = join(directory, alpha ? "thumbnail.png" : "thumbnail.jpg");
      writeFileSync(output, bytes);
      const { stdout } = await run("/usr/bin/sips", ["-g", "pixelWidth", "-g", "hasAlpha", output]);
      assert.match(stdout, alpha ? /pixelWidth: 240/ : /pixelWidth: 512/);
      assert.match(stdout, alpha ? /hasAlpha: yes/ : /hasAlpha: no/);
    }
  },
);
