// Run with: npx tsx src/detail-layout.test.ts
import assert from "node:assert/strict";
import { DETAIL_CONTENT_WIDTH, GRID_MAX_HEIGHT_WITH_METADATA, GRID_WEEKS, gridSize } from "./detail-layout";

// Raycast 2.5.2's markdown box above a metadata panel: 216 pt, less 16 pt padding at each end
// and 8 pt below an image. Anything taller scrolls, and Raycast fades the box's bottom edge.
const box = 216 - 16 * 2 - 8;
assert.ok(GRID_MAX_HEIGHT_WITH_METADATA <= box, "the budget fits the markdown box above the metadata");

// The grid: six weeks every month, as tall as the box allows and as wide as the metadata
// rows under it (465 pt pane, inset 16 pt each side), so its edges line up with theirs.
const grid = gridSize();
assert.equal(GRID_WEEKS, 6);
assert.ok(grid.height <= GRID_MAX_HEIGHT_WITH_METADATA, `grid ${grid.height} pt is too tall`);
assert.ok(GRID_MAX_HEIGHT_WITH_METADATA - grid.height < 1, "grid uses the height it has");
assert.equal(DETAIL_CONTENT_WIDTH, 433);
assert.ok(Math.abs(grid.width - DETAIL_CONTENT_WIDTH) < 1e-9, "grid spans the metadata width");

console.log("detail-layout: all tests passed");
