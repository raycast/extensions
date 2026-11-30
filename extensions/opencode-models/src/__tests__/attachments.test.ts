import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_ATTACHMENT_BYTES, extractUserPromptParts } from "../lib/attachments.ts";
import { OpenCodeModelsError } from "../lib/errors.ts";

describe("attachments handling", () => {
  it("extracts text and converts inline base64, data URI, Uint8Array, ArrayBuffer, file URL, and https URL", async () => {
    const rawBytes = new Uint8Array([1, 2, 3, 4]);
    const buf = new ArrayBuffer(2);
    new Uint8Array(buf).set([9, 10]);

    const res = await extractUserPromptParts(
      [
        { type: "text", text: "Look at these:" },
        { type: "file", data: "data:image/png;base64,AQID", mediaType: "image/png" },
        { type: "file", data: "BAUG", mediaType: "image/jpeg" },
        { type: "file", data: rawBytes, mediaType: "image/webp" },
        { type: "file", data: buf, mediaType: "image/png" },
        { type: "file", data: new URL("file:///tmp/sample.png"), mediaType: "image/png" },
        { type: "file", data: new URL("https://example.com/pic.png"), mediaType: "image/png" },
      ],
      {
        readFile: async (p) => {
          assert.equal(p, "/tmp/sample.png");
          return Buffer.from("pngdata");
        },
      },
    );

    assert.equal(res.text, "Look at these:");
    assert.equal(res.files.length, 6);
    assert.deepEqual(res.files[0], { uri: "data:image/png;base64,AQID", source: { type: "inline" } });
    assert.deepEqual(res.files[1], { uri: "data:image/jpeg;base64,BAUG", source: { type: "inline" } });
    assert.deepEqual(res.files[2], { uri: "data:image/webp;base64,AQIDBA==", source: { type: "inline" } });
    assert.deepEqual(res.files[3], { uri: "data:image/png;base64,CQo=", source: { type: "inline" } });
    assert.deepEqual(res.files[4], {
      uri: `data:image/png;base64,${Buffer.from("pngdata").toString("base64")}`,
      source: { type: "inline" },
    });
    assert.deepEqual(res.files[5], {
      uri: "https://example.com/pic.png",
      source: { type: "uri", uri: "https://example.com/pic.png" },
    });
  });

  it("enforces the 20 MB per-attachment limit", async () => {
    const oversized = new Uint8Array(MAX_ATTACHMENT_BYTES + 1);
    await assert.rejects(
      () => extractUserPromptParts([{ type: "file", data: oversized, mediaType: "image/png" }]),
      (err) => err instanceof OpenCodeModelsError && err.code === "attachment_too_large",
    );
  });
});
