const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { ALL_COMMANDS } = require("../src/lib/commands.ts");
const { COMMAND_ICONS } = require("../src/lib/icons.ts");
const { BROWSER_SPECS } = require("../src/lib/types.ts");

const ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(ROOT, "src");
const ASSETS_ICONS_DIR = path.join(ROOT, "assets", "icons");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

describe("manifest and registry parity", () => {
  it("matches package.json commands 1:1 with src/*.tsx files", () => {
    const pkgCmdNames = new Set(pkg.commands.map((c) => c.name));
    const srcCmdNames = new Set(
      fs
        .readdirSync(SRC_DIR)
        .filter((f) => f.endsWith(".tsx"))
        .map((f) => f.replace(/\.tsx$/, "")),
    );
    assert.deepEqual([...pkgCmdNames].sort(), [...srcCmdNames].sort());
  });

  it("matches every cmd-* entry in package.json with ALL_COMMANDS and COMMAND_ICONS", () => {
    const cmdById = new Map(ALL_COMMANDS.map((c) => [c.id, c]));
    const flatCommands = pkg.commands.filter((c) => c.name.startsWith("cmd-"));
    assert.equal(ALL_COMMANDS.length, 84);
    assert.equal(pkg.commands.length, 100);
    assert.equal(flatCommands.length, ALL_COMMANDS.length);

    const noViewNames = pkg.commands
      .filter((c) => c.mode === "no-view")
      .map((c) => c.name)
      .sort();
    assert.deepEqual(noViewNames, ["cmd-reverse-lines", "cmd-reverse-text", "cmd-shuffle-lines", "cmd-slugify"]);

    for (const pc of flatCommands) {
      const idMatch = /\((textPowerTools\.[^)]+)\)/.exec(pc.description);
      assert.ok(idMatch, `Missing command id in description for ${pc.name}`);
      const id = idMatch[1];
      const def = cmdById.get(id);
      assert.ok(def, `Unknown command id ${id} in ${pc.name}`);

      assert.equal(pc.title, def.title, `Title mismatch for ${pc.name}`);
      assert.equal(pc.icon, COMMAND_ICONS[id], `Icon mismatch for ${pc.name}`);

      const src = fs.readFileSync(path.join(SRC_DIR, `${pc.name}.tsx`), "utf8");
      const defParams = def.parameters ?? [];
      const instant = ["reverseLines", "shuffleLines", "slugify", "reverseText"].includes(
        id.replace("textPowerTools.", ""),
      );
      assert.equal(!!def.instant, instant, pc.name);
      if (instant) assert.ok(defParams.every((p) => p.inline === false && !p.required));
      if (instant || (defParams.length === 0 && !def.customView)) {
        assert.equal(pc.mode, "no-view", `${pc.name} should run immediately but mode is ${pc.mode}`);
        assert.ok(src.includes("runNoViewCommand"), `${pc.name} is no-view but does not use runNoViewCommand`);
        assert.equal((pc.arguments ?? []).length, 0, `${pc.name} is no-view but declares arguments`);
      } else if (def.customView === "convertCase") {
        assert.equal(pc.mode, "view", `${pc.name} uses customView convertCase so mode must be view`);
        assert.ok(
          src.includes("ConvertCaseView"),
          `${pc.name} uses customView convertCase but does not use ConvertCaseView`,
        );
      } else if (def.customView === "regexTester") {
        assert.equal(pc.mode, "view", `${pc.name} uses customView regexTester so mode must be view`);
        assert.ok(
          src.includes("RegexTesterView"),
          `${pc.name} uses customView regexTester but does not use RegexTesterView`,
        );
      } else if (def.customView === "textSlots") {
        assert.equal(pc.mode, "view", `${pc.name} uses customView textSlots so mode must be view`);
        assert.ok(
          src.includes("TextSlotsDirectCommand"),
          `${pc.name} uses customView textSlots but does not use TextSlotsDirectCommand`,
        );
      } else if (def.customView === "optionList") {
        assert.equal(pc.mode, "view", `${pc.name} uses customView optionList so mode must be view`);
        assert.ok(
          src.includes("DirectOptionListCommand"),
          `${pc.name} uses customView optionList but does not use DirectOptionListCommand`,
        );
      } else {
        assert.equal(pc.mode, "view", `${pc.name} has params but mode is ${pc.mode}`);
        assert.ok(src.includes("DirectCommand"), `${pc.name} is view mode but does not use DirectCommand`);
        assert.ok(
          !src.includes("DirectOptionListCommand"),
          `${pc.name} is form-only but imports DirectOptionListCommand`,
        );
        assert.ok(!src.includes("OptionListView"), `${pc.name} is form-only but imports OptionListView`);
      }

      // Direct registry import check: never import from ./lib/commands
      assert.ok(
        /from\s+"\.\/lib\/registry\/[^"]+"/.test(src),
        `${pc.name}.tsx must import directly from ./lib/registry/...`,
      );
      assert.ok(!src.includes("./lib/commands"), `${pc.name}.tsx must never import from ./lib/commands`);

      // Inline arguments: <= 3, matching exact slice def.parameters.filter(p => p.inline !== false).slice(0, 3)
      const pkgArgs = pc.arguments ?? [];
      const expectedParams = defParams.filter((p) => p.inline !== false).slice(0, 3);
      assert.ok(pkgArgs.length <= 3, `${pc.name} declares more than 3 inline arguments (${pkgArgs.length})`);
      assert.equal(pkgArgs.length, expectedParams.length, `Arg count mismatch for ${pc.name}`);

      for (let i = 0; i < pkgArgs.length; i++) {
        const a = pkgArgs[i];
        const p = expectedParams[i];
        assert.equal(a.name, p.name, `Arg name mismatch at index ${i} for ${pc.name}`);
        if (def.customView === "optionList" || def.customView === "textSlots") {
          assert.equal(Boolean(a.required), false, `Arg ${pc.name}.${a.name} must be optional for ${def.customView}`);
        } else {
          const expectedReq = Boolean(p.required || p.requireInlineSelection);
          assert.equal(Boolean(a.required), expectedReq, `Arg required mismatch for ${pc.name}.${a.name}`);
        }
        if (a.type === "dropdown" && p.options) {
          assert.deepEqual(
            (a.data ?? []).map((x) => x.value),
            p.options.map((x) => x.value),
            `Arg options mismatch for ${pc.name}.${a.name}`,
          );
        }
      }
    }
  });

  it("has valid light and @dark 512x512 icon pairs for all commands and no unused assets/icons files", () => {
    const cmdIds = new Set(ALL_COMMANDS.map((c) => c.id));
    for (const id of cmdIds) {
      assert.ok(COMMAND_ICONS[id], `Missing icon in COMMAND_ICONS for ${id}`);
    }
    for (const id of Object.keys(COMMAND_ICONS)) {
      assert.ok(cmdIds.has(id), `Extra icon in COMMAND_ICONS for ${id}`);
    }

    const usedIcons = new Set();
    for (const c of pkg.commands) {
      if (c.icon) {
        usedIcons.add(c.icon);
      }
    }
    for (const icon of Object.values(COMMAND_ICONS)) {
      usedIcons.add(icon);
    }

    const expectedAssetIcons = new Set();
    for (const icon of usedIcons) {
      assert.ok(icon.endsWith(".png") && !icon.endsWith("@dark.png"), `Expected base light PNG icon path: ${icon}`);
      const darkIcon = icon.replace(/\.png$/, "@dark.png");
      assert.ok(fs.existsSync(path.join(ROOT, "assets", icon)), `Missing light icon file assets/${icon}`);
      assert.ok(fs.existsSync(path.join(ROOT, "assets", darkIcon)), `Missing dark icon file assets/${darkIcon}`);
      expectedAssetIcons.add(icon);
      expectedAssetIcons.add(darkIcon);
    }

    const assetFiles = fs.readdirSync(ASSETS_ICONS_DIR).sort();
    const assetIcons = assetFiles.map((f) => `icons/${f}`);
    const unusedIcons = assetIcons.filter((icon) => !expectedAssetIcons.has(icon));
    assert.deepEqual(unusedIcons, [], `Unused icon files: ${unusedIcons.join(", ")}`);
    assert.equal(assetIcons.length, expectedAssetIcons.size);

    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const file of assetFiles) {
      const buf = fs.readFileSync(path.join(ASSETS_ICONS_DIR, file));
      assert.ok(buf.length >= 24 && buf.subarray(0, 8).equals(pngSig), `Invalid PNG signature: assets/icons/${file}`);
      assert.equal(buf.readUInt32BE(16), 512, `Expected width 512 for assets/icons/${file}`);
      assert.equal(buf.readUInt32BE(20), 512, `Expected height 512 for assets/icons/${file}`);
    }
  });

  it("exposes every command category in its browser in BROWSER_SPECS", () => {
    const coveredCats = new Set();
    for (const browser of BROWSER_SPECS) {
      const browserPath = path.join(SRC_DIR, `${browser.name}.tsx`);
      assert.ok(fs.existsSync(browserPath), `Missing browser file src/${browser.name}.tsx`);
      const txt = fs.readFileSync(browserPath, "utf8");
      if (browser.name === "text-slots") {
        assert.ok(txt.includes("TextSlotsView"), "text-slots.tsx must render TextSlotsView");
        for (const cat of browser.categories) {
          coveredCats.add(cat);
        }
        continue;
      }
      assert.ok(
        /from\s+"\.\/lib\/registry\/[^"]+"/.test(txt),
        `Browser ${browser.name}.tsx must import from ./lib/registry/...`,
      );
      assert.ok(!txt.includes("./lib/commands"), `Browser ${browser.name}.tsx must never import from ./lib/commands`);
      assert.ok(!txt.includes("ALL_COMMANDS"), `Browser ${browser.name}.tsx must never import ALL_COMMANDS`);

      const registryMatches = [
        ...txt.matchAll(/import\s+\{\s*([A-Z0-9_]+)\s*\}\s+from\s+"(\.\/lib\/registry\/[^"]+)"/g),
      ];
      assert.ok(registryMatches.length > 0, `Browser ${browser.name}.tsx must import at least one registry array`);
      const importedCmdIds = new Set();
      for (const [, exportName, relPath] of registryMatches) {
        const mod = require(path.join(SRC_DIR, `${relPath.slice(2)}.ts`));
        const arr = mod[exportName];
        assert.ok(Array.isArray(arr), `Export ${exportName} in ${relPath} must be an array`);
        for (const cmd of arr) {
          importedCmdIds.add(cmd.id);
        }
      }
      for (const cat of browser.categories) {
        for (const cmd of ALL_COMMANDS.filter((c) => c.category === cat)) {
          assert.ok(importedCmdIds.has(cmd.id), `Browser ${browser.name}.tsx missing command ${cmd.id}`);
        }
        coveredCats.add(cat);
      }
    }
    for (const cmd of ALL_COMMANDS) {
      assert.ok(coveredCats.has(cmd.category), `Category ${cmd.category} (${cmd.id}) not in any BROWSER_SPECS browser`);
    }
  });

  it("includes the pipelines workbench entry point and icon", () => {
    const pipelinesCmd = pkg.commands.find((c) => c.name === "pipelines");
    assert.ok(pipelinesCmd, "Missing pipelines command in package.json");
    assert.equal(pipelinesCmd.mode, "view", "pipelines command must be view mode");
    assert.equal(pipelinesCmd.icon, "icons/pipelines.png", "pipelines icon mismatch");
    assert.ok(fs.existsSync(path.join(SRC_DIR, "pipelines.tsx")), "Missing src/pipelines.tsx");
    assert.ok(fs.existsSync(path.join(ASSETS_ICONS_DIR, "pipelines.png")), "Missing assets/icons/pipelines.png");
    assert.ok(
      fs.existsSync(path.join(ASSETS_ICONS_DIR, "pipelines@dark.png")),
      "Missing assets/icons/pipelines@dark.png",
    );
  });

  it("includes the recent-outputs entry point, icon, and repeat-last view entry", () => {
    const recentCmd = pkg.commands.find((c) => c.name === "recent-outputs");
    assert.ok(recentCmd, "Missing recent-outputs command in package.json");
    assert.equal(recentCmd.mode, "view", "recent-outputs command must be view mode");
    assert.equal(recentCmd.icon, "icons/recent-outputs.png", "recent-outputs icon mismatch");
    assert.ok(fs.existsSync(path.join(SRC_DIR, "recent-outputs.tsx")), "Missing src/recent-outputs.tsx");
    assert.ok(
      fs.existsSync(path.join(ASSETS_ICONS_DIR, "recent-outputs.png")),
      "Missing assets/icons/recent-outputs.png",
    );
    assert.ok(
      fs.existsSync(path.join(ASSETS_ICONS_DIR, "recent-outputs@dark.png")),
      "Missing assets/icons/recent-outputs@dark.png",
    );
    const recentViewSource = fs.readFileSync(path.join(SRC_DIR, "components", "RecentOutputsView.tsx"), "utf8");
    assert.ok(recentViewSource.includes("RepeatLastView"), "Recent Outputs must expose Repeat Last Operation");
  });
});
