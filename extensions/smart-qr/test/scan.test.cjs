const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
let decode;
require("node:test").before(async () => {
  ({ default: decode } = await import("../src/decode.mjs"));
});

function scan(name, x, y) {
  const image = execFileSync("assets/scanner", ["test", "test/fixtures/" + name + ".png"], {
    maxBuffer: 40_000_000,
  });
  if (x !== undefined) {
    image.writeInt32LE(x, 8);
    image.writeInt32LE(y, 12);
  }
  return decode(image).sort();
}

const url = "https://emfont.com";
test("ordinary code", () => assert.deepEqual(scan("plain"), [url]));
test("50px without border", () => assert.deepEqual(scan("small"), [url]));
test("inverted code", () => assert.deepEqual(scan("dark"), ["https://emtech.cc"]));
test("two codes", () => assert.deepEqual(scan("multi"), [url, "second"]));
test("blank image", () => assert.deepEqual(scan("empty"), []));
test("near pointer", () => assert.deepEqual(scan("big", 2095, 1375), [url]));
test("far from pointer", () => assert.deepEqual(scan("big", 100, 100), [url]));

for (const name of ["inverted", "try"]) {
  test("README example " + name, () => {
    const image = execFileSync("assets/scanner", ["test", "docs/" + name + ".png"]);
    assert.deepEqual(decode(image), ["Smart QR OK"]);
  });
}

// Recreate the default elvismao.com/code/qr/ grid at its observed CSS size.
// The 2x code is wider than both the 920px cursor crop and the 960px tiles.
test("default generator on a dark desktop", async (t) => {
  const grid = execFileSync("assets/scanner", ["test", "test/fixtures/generator.png"]);
  const expected = ["https://elvismao.com/code/qr/"];
  const ink = 0xffc29b74, paper = 0xffebf4f6;
  for (const scale of [1, 2]) {
    const size = 624 * scale, width = 1920 * scale, height = 1080 * scale;
    const left = 861 * scale, top = 237 * scale;
    const pixels = new Uint32Array(width * height + 4).fill(0xff161616);
    const selection = new Uint32Array(size * size + 4);
    pixels.set([width, height, -1, -1]);
    selection.set([size, size, -1, -1]);
    for (let y = 180 * scale; y < 900 * scale; y++) {
      const start = 4 + y * width + 320 * scale;
      pixels.fill(paper, start, start + 1280 * scale);
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const index = Math.floor(25 * y / size) * 25 + Math.floor(25 * x / size);
        const color = grid[16 + 4 * index] < 128 ? ink : paper;
        pixels[4 + (top + y) * width + left + x] = color;
        selection[4 + y * size + x] = color;
      }
    }
    await t.test(scale + "x selection", () => assert.deepEqual(decode(Buffer.from(selection.buffer)), expected));
    for (const [name, x, y] of [["center", 1173, 549], ["edge", 886, 250], ["form", 370, 230]]) {
      await t.test(scale + "x " + name, () => {
        pixels.set([x * scale, y * scale], 2);
        assert.deepEqual(decode(Buffer.from(pixels.buffer)), expected);
      });
    }
  }
});
