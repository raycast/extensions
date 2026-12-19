import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { test } from "node:test";
import { loadCatalog, offlineStickers, previewFile, stickerFile } from "../src/catalog.ts";
import { keywords } from "../src/picker.ts";

test("padded previews and clipboard files share only validated, size-limited downloads", async (t) => {
  const folder = await mkdtemp("./.test-");
  t.after(() => rm(folder, { recursive: true }));
  const face = { id: "05-01", name: "Hard hat", category: "Hats & gear", copyImage: "stickers/05-01.a.png" };
  // A transparent 170 × 170 PNG and a 1 × 1 PNG, both below the byte limit.
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAKoAAACqCAYAAAA9dtSCAAAAh0lEQVR4nO3BAQ0AAADCoPdPbQ43oAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABeDcRJAAHo5CPnAAAAAElFTkSuQmCC",
    "base64",
  );
  const singlePixel = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  let downloads = 0;
  const server = createServer((request, response) => {
    if (request.url === "/example/stickers.json") return response.end(JSON.stringify([face]));
    downloads++;
    if (request.url === "/example/stickers/05-01.a.png") return response.end(png);
    if (request.url === "/example/stickers/large.png") {
      // A valid header without a Content-Length. The limit must apply to the body.
      response.write(png);
      return response.end(Buffer.alloc(256 * 1024));
    }
    response.end(singlePixel);
  });
  server.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");

  const address = `http://127.0.0.1:${server.address().port}/example/stickers.json`;
  const [sticker] = await loadCatalog(address);
  assert.ok(keywords(sticker).includes("construction"));
  face.tags = "winter smile";
  const [tagged] = await loadCatalog(address);
  assert.ok(keywords(tagged).includes("winter"));
  assert.ok(keywords(tagged).includes("smiling"));
  assert.ok(!keywords(tagged).includes("construction"));
  assert.deepEqual(offlineStickers([sticker], folder), []);
  const [preview, file] = await Promise.all([previewFile(sticker, folder), stickerFile(sticker, folder)]);
  assert.equal(downloads, 1);
  const svg = await readFile(preview, "utf8");
  assert.match(svg, /viewBox="0 0 96 96"/);
  assert.match(svg, /<image x="8" y="8" width="80" height="80"/);
  assert.deepEqual(Buffer.from(svg.match(/base64,([^"]+)/)[1], "base64"), png);
  assert.deepEqual(await readFile(file), png);

  face.copyImage = "stickers/05-01.b.png";
  const [changed] = await loadCatalog(address);
  await assert.rejects(stickerFile(changed, folder), /170 × 170/);

  face.copyImage = "file:///private/secret.png";
  await assert.rejects(loadCatalog(address), /catalog server/);

  face.copyImage = "stickers/large.png";
  const [oversized] = await loadCatalog(address);
  await assert.rejects(previewFile(oversized, folder), /too large/);
  assert.deepEqual(offlineStickers([oversized], folder), []);

  face.name = "x".repeat(1024 * 1024);
  await assert.rejects(loadCatalog(address), /too large/);

  server.close();
  assert.equal(await previewFile(sticker, folder), preview);
  assert.equal(await stickerFile(sticker, folder), file);
  assert.deepEqual(offlineStickers([sticker, changed], folder), [sticker]);
});
