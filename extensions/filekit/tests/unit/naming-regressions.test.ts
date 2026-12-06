import { describe, expect, it } from "vitest";
import { suggestBaseName, detectClipboard } from "../../src/lib/clipboard/detect";
import { withExtension } from "../../src/lib/clipboard/save";
import { hasRealExtension } from "../../src/lib/filesystem/names";
import { planQuickFile } from "../../src/lib/templates/quick";
import { allTemplates, findTemplate } from "../../src/lib/templates/registry";
import { browsePath, isPathQuery, spotlightFolderQuery } from "../../src/lib/folders";
import { pickInstalled, terminalOpenArgs, KNOWN_TERMINALS, TERMINAL_APP } from "../../src/lib/apps/catalog";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tempDir } from "../helpers";

describe("clipboard file names (bug: “Clipboard … 18.38.48” had no extension)", () => {
  it("always adds the extension to suggested names", () => {
    const now = new Date(2026, 11, 2, 18, 38, 48);
    const base = suggestBaseName(detectClipboard({ text: "hello" }), now);
    expect(base).toBe("Clipboard 2026-12-02 at 18.38.48");
    expect(withExtension(base, "txt")).toBe("Clipboard 2026-12-02 at 18.38.48.txt");
    expect(withExtension(suggestBaseName(detectClipboard({ text: "# Notes v1.2\n- a\n- b" })), "md")).toBe(
      "Notes v1.2.md",
    );
  });

  it("keeps a real extension the user typed, but not a version number", () => {
    expect(withExtension("data.csv", "txt", true)).toBe("data.csv");
    expect(withExtension("report v1.2", "txt", true)).toBe("report v1.2.txt");
    expect(withExtension("photo", "png", true)).toBe("photo.png");
  });

  it("recognises real extensions", () => {
    expect(hasRealExtension("a.md")).toBe(true);
    expect(hasRealExtension("a.tar.gz")).toBe(true);
    expect(hasRealExtension("a.mp3")).toBe(true);
    expect(hasRealExtension("at 18.38.48")).toBe(false);
    expect(hasRealExtension("v1.2")).toBe(false);
    expect(hasRealExtension(".env")).toBe(false);
  });

  it("gives Quick New File names with version numbers the default type", () => {
    const templates = allTemplates();
    const txt = findTemplate(templates, "txt")!;
    expect(planQuickFile("report v1.2", templates, txt, "untitled").name).toBe("report v1.2.txt");
    expect(planQuickFile(".prettierrc", templates, txt, "untitled").name).toBe(".prettierrc");
    expect(planQuickFile(".env.local", templates, txt, "untitled").name).toBe(".env.local");
  });
});

describe("destination browsing", () => {
  it("recognises path queries and builds safe Spotlight queries", () => {
    expect(isPathQuery("~/Dev")).toBe(true);
    expect(isPathQuery("/tmp")).toBe(true);
    expect(isPathQuery("projects")).toBe(false);
    expect(spotlightFolderQuery('my "proj*"')).toBe(
      'kMDItemContentType == "public.folder" && kMDItemFSName == "*my proj*"cd',
    );
    expect(spotlightFolderQuery("a")).toBeUndefined();
  });

  it("lists matching folders for a typed path", async () => {
    const home = await tempDir();
    await mkdir(join(home, "Developer/raycast"), { recursive: true });
    await mkdir(join(home, "Desktop"));
    await mkdir(join(home, "Documents"));
    await mkdir(join(home, ".hidden"));
    expect(await browsePath("~/De", home)).toEqual([join(home, "Desktop"), join(home, "Developer")]);
    expect(await browsePath("~/Developer/", home)).toEqual([join(home, "Developer"), join(home, "Developer/raycast")]);
    expect(await browsePath("~/", home)).toEqual([
      home,
      join(home, "Desktop"),
      join(home, "Developer"),
      join(home, "Documents"),
    ]);
  });
});

describe("default apps", () => {
  it("prefers an installed third-party terminal and opens folders correctly", () => {
    const installed = [
      TERMINAL_APP,
      { name: "Ghostty", path: "/Applications/Ghostty.app", bundleId: "com.mitchellh.ghostty" },
    ];
    const picked = pickInstalled(installed, KNOWN_TERMINALS);
    expect(picked?.name).toBe("Ghostty");
    expect(terminalOpenArgs(picked!, "/x y")).toEqual(["-a", "/Applications/Ghostty.app", "/x y"]);
    expect(terminalOpenArgs({ name: "kitty", path: "/A/kitty.app", bundleId: "net.kovidgoyal.kitty" }, "/d")).toEqual([
      "-na",
      "/A/kitty.app",
      "--args",
      "--single-instance",
      "--directory",
      "/d",
    ]);
    expect(pickInstalled([TERMINAL_APP], KNOWN_TERMINALS)).toBeUndefined();
  });
});
