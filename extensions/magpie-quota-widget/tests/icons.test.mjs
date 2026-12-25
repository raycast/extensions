import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import zlib from "node:zlib";
import { load } from "./helpers.mjs";

const svg = Buffer.from('<svg width="1em" height="1em" fill="currentColor"/>');
const png = Buffer.from("89504e470d0a1a0a", "hex");

// Minimal local headers + central directory, with offsets relative to the ZIP
// rather than the executable that contains it.
function archive(entries) {
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const [filename, method, data, compressed = data] of entries) {
    const name = Buffer.from(`assets/icons/${filename}`);
    const header = Buffer.alloc(30);
    const entry = Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(method, 8);
    header.writeUInt32LE(zlib.crc32(data), 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    entry.writeUInt32LE(0x02014b50);
    header.copy(entry, 6, 4, 30);
    entry.writeUInt32LE(offset, 42);
    parts.push(header, name, compressed);
    directory.push(entry, name);
    offset += header.length + name.length + compressed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  const central = Buffer.concat(directory);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([Buffer.from("MZ"), ...parts, central, end]);
}

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "magpie-icon-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const exe = path.join(root, "Programs/magpie/magpie.exe");
  const out = path.join(root, "magpie-icons");
  const custom = path.join(root, ".config/magpie/icons");
  for (const dir of [path.dirname(exe), out, custom])
    fs.mkdirSync(dir, { recursive: true });
  const calls = { stat: 0, realpath: 0, extract: 0 };
  let clock = 0;
  function resolver(zstd = true, fileOps = fs.promises) {
    const zip = load("lib/icon-archive", {
      "node:fs/promises": fileOps,
      "node:zlib": zstd ? zlib : { ...zlib, zstdDecompressSync: undefined },
    });
    return load(
      "lib/icons",
      {
        "@raycast/api": {
          environment: { supportPath: root },
          Icon: { Plug: "plug" },
          Color: { PrimaryText: "text" },
        },
        "node:os": { homedir: () => root },
        "node:fs": {
          ...fs,
          statSync(...args) {
            calls.stat++;
            return fs.statSync(...args);
          },
          realpathSync(...args) {
            calls.realpath++;
            return fs.realpathSync(...args);
          },
        },
        "./icon-archive": {
          ...zip,
          extractMagpieIcons(...args) {
            calls.extract++;
            return zip.extractMagpieIcons(...args);
          },
        },
      },
      {
        process: {
          platform: "win32",
          env: {
            LOCALAPPDATA: root,
            PATH: Array.from({ length: 20 }, (_, i) =>
              path.join(root, `bin${i}`),
            ).join(path.delimiter),
          },
        },
        Date: { now: () => clock },
      },
    ).resolveProviderIcons;
  }
  return {
    root,
    exe,
    out,
    custom,
    resolver,
    calls,
    advance: (ms) => {
      clock += ms;
    },
  };
}

test("a fresh cache handles ZIP methods 0, 8 and 93 and isolates damaged or oversized entries", async (t) => {
  const { exe, out, resolver } = fixture(t);
  const big = Buffer.alloc(1024 * 1024 + 1);
  const zip = archive([
    ["bad.svg", 93, svg, Buffer.from("broken")],
    ["too-big.svg", 8, big, zlib.deflateRawSync(big)],
    ["../escape.svg", 0, svg],
    ["unsupported.svg", 97, svg],
    ["codex-color.svg", 93, svg, zlib.zstdCompressSync(svg)],
    ["old.svg", 8, svg, zlib.deflateRawSync(svg)],
    ["image.png", 0, png],
  ]);
  // Force the ZIP end record to cross a search block boundary.
  fs.writeFileSync(
    exe,
    Buffer.concat([zip, Buffer.alloc(4 * 1024 * 1024 - 10)]),
  );
  const icons = await resolver()([
    { id: "codex" },
    { id: "bad" },
    { id: "image" },
  ]);
  assert.deepEqual(fs.readdirSync(out).sort(), [
    ".stamp.json",
    "codex-color.svg",
    "image.png",
    "old.svg",
  ]);
  assert.equal(icons.get("bad"), "plug");
  assert.equal(icons.get("codex").tintColor, "text");
  assert.match(
    fs.readFileSync(icons.get("codex").source, "utf8"),
    /viewBox="0 0 64 64"/,
  );
  assert.deepEqual(fs.readFileSync(icons.get("image").source), png);
});

test("an unversioned stamp triggers one upgrade; memory and disk hits avoid extraction", async (t) => {
  const { exe, out, resolver, calls } = fixture(t);
  fs.writeFileSync(
    exe,
    archive([["openai.svg", 93, svg, zlib.zstdCompressSync(svg)]]),
  );
  const { size, mtimeMs } = fs.statSync(exe);
  const stamp = path.join(out, ".stamp.json");
  fs.writeFileSync(
    stamp,
    JSON.stringify({ exePath: fs.realpathSync(exe), size, mtimeMs }),
  );
  const all = Array.from({ length: 12 }, (_, i) => ({
    id: `p${i}`,
    iconKey: "openai",
  }));
  const resolve = resolver();
  const [icons] = await Promise.all([resolve(all), resolve(all)]);
  assert.equal(icons.size, 12);
  assert.equal(icons.get("p11").source, path.join(out, "openai.svg"));
  assert.ok(JSON.parse(fs.readFileSync(stamp, "utf8")).version);
  assert.deepEqual(calls, { stat: 1, realpath: 1, extract: 1 });
  await resolve(all);
  assert.deepEqual(calls, { stat: 2, realpath: 2, extract: 1 });
  await resolver()(all);
  assert.deepEqual(calls, { stat: 3, realpath: 3, extract: 1 });
  fs.appendFileSync(exe, "update");
  await resolve(all);
  assert.equal(calls.extract, 2);
});

test("without Zstandard, PNG still works; upgrading the runtime invalidates the partial cache", async (t) => {
  const { exe, resolver, calls } = fixture(t);
  fs.writeFileSync(
    exe,
    archive([
      ["new.svg", 93, svg, zlib.zstdCompressSync(svg)],
      ["old.png", 0, png],
    ]),
  );
  const providers = [{ id: "old" }, { id: "new" }];
  const initial = await resolver(false)(providers);
  assert.equal(initial.get("new"), "plug");
  assert.ok(initial.get("old").source);
  const updated = await resolver()(providers);
  assert.ok(updated.get("new").source);
  assert.equal(calls.extract, 2);
});

test("a write failure leaves the previous cache intact and retries on the next eligible refresh", async (t) => {
  const { exe, out, resolver, calls, advance } = fixture(t);
  fs.writeFileSync(
    exe,
    archive([
      ["one.png", 0, png],
      ["two.png", 0, png],
    ]),
  );
  const stamp = path.join(out, ".stamp.json");
  const old = path.join(out, "one.png");
  fs.writeFileSync(stamp, "{}");
  fs.writeFileSync(old, "previous");
  let locked = true;
  const resolve = resolver(true, {
    ...fs.promises,
    async writeFile(file, data) {
      if (locked && path.basename(file) === "two.png")
        throw new Error("locked");
      return fs.promises.writeFile(file, data);
    },
  });
  const providers = [{ id: "one" }, { id: "two" }];
  const failed = await resolve(providers);
  assert.equal(failed.get("one").source, old);
  assert.equal(failed.get("two"), "plug");
  assert.deepEqual(fs.readdirSync(out).sort(), [".stamp.json", "one.png"]);
  assert.equal(fs.readFileSync(stamp, "utf8"), "{}");
  assert.equal(fs.readFileSync(old, "utf8"), "previous");
  locked = false;
  await resolve(providers);
  assert.equal(calls.extract, 1);
  advance(60_000);
  const retried = await resolve(providers);
  assert.equal(calls.extract, 2);
  assert.ok(retried.get("two").source);
  assert.deepEqual(fs.readFileSync(old), png);
  assert.ok(JSON.parse(fs.readFileSync(stamp, "utf8")).version);
});

test("an unchanged binary without readable icons is only scanned once", async (t) => {
  const { exe, resolver, calls } = fixture(t);
  fs.writeFileSync(exe, "not a ZIP");
  const resolve = resolver();
  for (const loadIcons of [resolve, resolve, resolver()]) {
    assert.equal((await loadIcons([{ id: "p" }])).get("p"), "plug");
  }
  assert.equal(calls.extract, 1);
});

test("missing binary searches PATH once per minute; a later installation clears cached fallbacks", async (t) => {
  const { exe, resolver, advance, calls } = fixture(t);
  const providers = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}` }));
  const resolve = resolver();
  assert.equal((await resolve(providers)).get("p0"), "plug");
  assert.equal(calls.stat, 21);
  advance(15_000);
  await resolve(providers);
  assert.equal(calls.stat, 21);
  fs.writeFileSync(exe, archive([["p0.png", 0, png]]));
  advance(45_000);
  assert.ok((await resolve(providers)).get("p0").source);
  assert.equal(calls.stat, 22);
});

test("custom icons take precedence, skip executable lookup, and can disappear and return", async (t) => {
  const { custom, exe, resolver, calls } = fixture(t);
  const source = path.join(custom, "custom.png");
  const providers = [{ id: "p", iconKey: "file:custom.png" }];
  fs.writeFileSync(exe, archive([["p.png", 0, png]]));
  fs.writeFileSync(source, png);
  const resolve = resolver();
  assert.equal((await resolve(providers)).get("p").source, source);
  assert.equal(calls.stat, 0);
  fs.unlinkSync(source);
  assert.equal(
    path.basename((await resolve(providers)).get("p").source),
    "p.png",
  );
  fs.writeFileSync(source, png);
  assert.equal((await resolve(providers)).get("p").source, source);
  assert.equal(calls.stat, 1);
});
