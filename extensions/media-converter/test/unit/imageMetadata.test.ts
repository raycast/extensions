import { it } from "node:test";
import assert from "node:assert/strict";
import { imageMetadataPolicy } from "../../src/utils/imageMetadata";

it("inherits the existing strip preference until an image default is chosen", () => {
  assert.equal(imageMetadataPolicy(undefined, { imageMetadata: "inherit", defaultStripMetadata: true }), "strip");
  assert.equal(imageMetadataPolicy(undefined, { imageMetadata: "location", defaultStripMetadata: true }), "location");
  assert.equal(imageMetadataPolicy(undefined, {}), "preserve");
});

it("uses per-conversion settings ahead of preferences and gives strip priority", () => {
  assert.equal(imageMetadataPolicy({ stripMetadata: false }, { imageMetadata: "strip" }), "preserve");
  assert.equal(imageMetadataPolicy({ removeLocation: true, stripMetadata: false }, {}), "location");
  assert.equal(imageMetadataPolicy({ removeLocation: true, stripMetadata: true }, {}), "strip");
});
