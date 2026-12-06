import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import pkg from "../../package.json";
import { TOOLKITS } from "../../src/components/hub/toolkits";
import { MEDIA_TOOL_ICONS, PDF_TOOL_ICONS, SECURITY_TOOL_ICONS } from "../../src/components/tool-icons";

const ASSETS = join(__dirname, "..", "..", "assets");

/** Commands that are a toolkit themselves, or work in the background. */
const STANDALONE = new Set([
  "filekit-home",
  "file-actions",
  "pdf-toolkit",
  "media-toolkit",
  "security-privacy",
  "convert-files",
  "search-files",
  "new-file",
  "quick-new-file",
  "new-folder",
  "copy-path",
  "resize-images",
  "optimize-images",
  "remove-image-metadata",
  "recognize-text",
  ...TOOLKITS.map((t) => t.command),
]);

describe("toolkits", () => {
  it("give every turned-off command a home, once per toolkit, and link only real commands", () => {
    const names = new Set(pkg.commands.map((c) => c.name));
    const grouped = TOOLKITS.flatMap((t) => t.sections.flatMap((s) => s.tools.map((x) => x.command)));
    for (const name of grouped) expect(names.has(name), name).toBe(true);
    for (const t of TOOLKITS) {
      const own = t.sections.flatMap((s) => s.tools.map((x) => x.command));
      expect(new Set(own).size, t.command).toBe(own.length);
      expect(names.has(t.command)).toBe(true);
      for (const s of t.sections)
        for (const tool of s.tools) expect(Boolean(tool.view) !== Boolean(tool.run)).toBe(true);
    }
    const homeless = pkg.commands
      .filter((c) => c.disabledByDefault && !STANDALONE.has(c.name) && !grouped.includes(c.name))
      .map((c) => c.name);
    expect(homeless).toEqual([]);
  });

  it("use a view for view commands and run no-view ones", () => {
    const mode = new Map(pkg.commands.map((c) => [c.name, c.mode]));
    for (const t of TOOLKITS)
      for (const s of t.sections)
        for (const tool of s.tools) expect(mode.get(tool.command), tool.command).toBe(tool.view ? "view" : "no-view");
  });

  it("have icons in light and dark for every command and every tool", () => {
    for (const c of pkg.commands) {
      expect(existsSync(join(ASSETS, c.icon)), c.icon).toBe(true);
      expect(existsSync(join(ASSETS, c.icon.replace(".png", "@dark.png"))), c.icon).toBe(true);
    }
    for (const name of new Set([
      ...Object.values(PDF_TOOL_ICONS),
      ...Object.values(MEDIA_TOOL_ICONS),
      ...Object.values(SECURITY_TOOL_ICONS),
    ])) {
      expect(existsSync(join(ASSETS, "tools", `${name}.png`)), name).toBe(true);
      expect(existsSync(join(ASSETS, "tools", `${name}@dark.png`)), name).toBe(true);
    }
  });
});
