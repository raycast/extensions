import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { getInstalledFonts, getWindowsFonts, groupFonts } from "../src/fonts.ts";

test("group faces by family, skipping hidden families and duplicate names", () => {
  const regular = { family: "Test", style: "Regular", _name: "Test-Regular" };
  const fonts = groupFonts([
    {
      path: "/Library/Fonts/Test.ttc",
      isSystem: false,
      typefaces: [regular, { family: ".Hidden", style: "Regular", _name: "Hidden" }],
    },
    {
      path: "/System/Library/Fonts/Test.ttc",
      isSystem: true,
      typefaces: [regular, { family: "Test", style: "Bold", _name: "Test-Bold" }],
    },
  ]);
  assert.deepEqual(fonts, [
    {
      name: "Test",
      path: "/Library/Fonts/Test.ttc",
      isSystem: false,
      styles: ["Regular", "Bold"],
      postScriptNames: ["Test-Regular", "Test-Bold"],
    },
  ]);
});

test("a missing user folder and an unreadable font do not prevent scanning", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "font-search-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "broken.ttf"), "invalid");
  const warn = t.mock.method(console, "warn", () => {});
  assert.deepEqual(await getWindowsFonts(root, join(root, "missing")), []);
  assert.equal(warn.mock.callCount(), 1);
});

test("Windows finds installed fonts and prefers the user's copy", { skip: process.platform !== "win32" }, async (t) => {
  const fonts = await getInstalledFonts();
  assert.ok(fonts.length > 0);
  for (const font of fonts) {
    for (const name of [font.name, ...font.styles, ...font.postScriptNames]) {
      assert.ok(name && !name.includes("\0"));
    }
  }

  const root = await mkdtemp(join(tmpdir(), "font-search-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const user = join(root, "Użytkownik");
  await mkdir(user);
  const file = fonts.find((font) => font.isSystem && /\.ttf$/i.test(font.path));
  assert.ok(file);
  const copy = join(user, "Copy.TTF");
  await copyFile(file.path, join(root, "system.ttf"));
  await copyFile(file.path, copy);
  const result = await getWindowsFonts(root, user);
  assert.equal(result.length, 1);
  assert.equal(result[0].name, file.name);
  assert.equal(result[0].isSystem, false);
  assert.equal(result[0].path, copy);
  assert.equal(result[0].postScriptNames.length, 1);
});
