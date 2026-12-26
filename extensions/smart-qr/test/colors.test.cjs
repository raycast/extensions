const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
let decode;
require("node:test").before(async () => {
  ({ default: decode } = await import("../src/decode.mjs"));
});

const palettes = {
  navy: ["142258", "fff1ba"],
  inverted: ["fff8cb", "321556"],
  redGreen: ["ff0000", "009400"],
  bluePurple: ["006cff", "bd00c3"],
  faint: ["cccccc", "d8d8d8"],
  mint: ["28dfaf", "fafafa"],
};

for (const [name, [ink, paper]] of Object.entries(palettes)) {
  test(name, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "smart-qr-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const base = join(dir, "base.png");
    const sample = join(dir, "sample.png");
    const payload = "https://example.org/scan";
    execFileSync("qrencode", ["-s", "6", "-m", "4", "--foreground=" + ink, "--background=" + paper, "-o", base, payload]);
    for (const angle of [0, 17, 45, 73, 90, 135, 180, 270, "perspective"]) {
      await t.test(String(angle), () => {
        const transform = angle === "perspective"
          ? ["-virtual-pixel", "background", "-distort", "Perspective", "0,0 20,32 197,0 172,1 197,197 196,180 0,197 2,192"]
          : ["-rotate", String(angle)];
        execFileSync("magick", [base, "-background", "#" + paper, ...transform, sample]);
        const image = execFileSync("assets/scanner", ["test", sample]);
        assert.deepEqual(decode(image), [payload]);
      });
    }
  });
}

for (const bg of ["white", "#202020"]) {
  for (const [name, [ink, paper]] of Object.entries(palettes)) {
    test(name + " under pointer on " + bg, (t) => {
      const dir = mkdtempSync(join(tmpdir(), "smart-qr-"));
      t.after(() => rmSync(dir, { recursive: true, force: true }));
      const file = join(dir, "page.png");
      const qr = execFileSync("qrencode", ["-s", "4", "--foreground=" + ink, "--background=" + paper, "-o", "-", "page"]);
      execFileSync("magick", ["png:-", "-background", "#" + paper, "-rotate", "31", "-background", bg, "-gravity", "center", "-extent", "720x480", file], { input: qr });
      const image = execFileSync("assets/scanner", ["test", file], { maxBuffer: 2_000_000 });
      image.writeInt32LE(360, 8);
      image.writeInt32LE(240, 12);
      assert.deepEqual(decode(image), ["page"]);
    });
  }
}
