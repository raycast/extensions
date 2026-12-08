import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { imageUrl, isPublicAddress, maxPhotoBytes, photo } from "../src/images.ts";
import { cormakLink } from "../src/wire.ts";

test("reference images are recognized by bytes and capped before encoding", async () => {
  const png = await readFile(new URL("../assets/extension-icon.png", import.meta.url));
  assert.equal(photo(png).mime_type, "image/png");
  assert.throws(() => photo(Buffer.from("<svg><script/></svg>")), /valid PNG/);
  assert.throws(() => photo(Buffer.alloc(maxPhotoBytes + 1)), /2.25 MB/);
  const oversized = Buffer.from(png);
  oversized.writeUInt32BE(50_000, 16);
  assert.throws(() => photo(oversized), /valid PNG/);
});

test("public HTTPS image import rejects LAN, loopback, alternate ports, and user info", () => {
  for (const url of [
    "http://example.com/photo.png",
    "https://127.0.0.1/photo",
    "https://2130706433/photo",
    "https://192.168.0.2/photo",
    "https://192.168.0.2.:444/photo",
    "https://[::1]/photo",
    "https://example.com:8080/photo",
    "https://owner:password@example.com/photo",
  ]) assert.throws(() => imageUrl(url), /public HTTPS/);
  for (const ip of ["169.254.169.254", "100.100.100.200", "198.18.1.1", "10.0.0.2", "240.0.0.1"]) {
    assert.equal(isPublicAddress(ip), false);
  }
  assert.equal(imageUrl("https://images.example.com/example.png").pathname, "/example.png");
});

test("Cormak billing links keep channel attribution", () => {
  const url = new URL(cormakLink("/billing"));
  assert.equal(url.origin, "https://app.cormak.app");
  assert.equal(url.pathname, "/billing");
  assert.equal(url.searchParams.get("utm_source"), "raycast");
  assert.equal(url.searchParams.get("utm_campaign"), "cormak_ai_3d_studio");
});
