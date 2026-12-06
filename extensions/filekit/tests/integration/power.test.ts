import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { probeCapabilities } from "../../src/lib/convert/capabilities";
import type { Capabilities } from "../../src/lib/convert/types";
import { BUILT_IN_SCAFFOLDS } from "../../src/lib/scaffold/builtin";
import {
  captureFolder,
  createProject,
  safeRelativePath,
  scaffoldVariables,
  validateScaffold,
} from "../../src/lib/scaffold/engine";
import { bundleSummary, combine, parseBundle, serializeBundle } from "../../src/lib/settings/bundle";
import { which } from "../../src/lib/shell/which";
import { newTemplateId, upsertTemplate, validateTemplate } from "../../src/lib/templates/custom";
import { allTemplates, matchTemplateForName } from "../../src/lib/templates/registry";
import { DEFAULT_RULES } from "../../src/lib/rename/plan";
import { describeStep, newWorkflow, runWorkflow, validateWorkflow } from "../../src/lib/workflows/engine";
import { handlers, tempDir } from "../helpers";

let caps: Capabilities;
beforeAll(async () => {
  caps = await probeCapabilities([]);
});

async function png(path: string, size = 64) {
  const script = `ObjC.import("Foundation"); ObjC.import("ImageIO"); ObjC.import("CoreGraphics");
function run(argv) {
  const n = parseInt(argv[1]);
  const ctx = $.CGBitmapContextCreate($(), n, n, 8, 0, $.CGColorSpaceCreateDeviceRGB(), 1);
  const dest = $.CGImageDestinationCreateWithURL($.NSURL.fileURLWithPath(argv[0]), $("public.png"), 1, $());
  $.CGImageDestinationAddImage(dest, $.CGBitmapContextCreateImage(ctx), $({ "{TIFF}": { Artist: "secret" } }));
  $.CGImageDestinationFinalize(dest);
  return "ok";
}`;
  const { runFile } = await import("../../src/lib/shell/run");
  await runFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", script, path, String(size)]);
}

describe("custom file templates", () => {
  it("validates and merges user templates into the registry", () => {
    const id = newTemplateId();
    const t = validateTemplate({
      id,
      label: "Astro Page",
      category: "Web",
      extension: "astro",
      content: "---\n---\n",
      keywords: ["astro"],
    });
    expect(t).toMatchObject({ id, category: "Web", extension: "astro" });
    expect(validateTemplate({ id: "evil", label: "x", content: "" })).toBeUndefined();
    expect(validateTemplate({ id, label: "x", content: "", extension: "a", fixedName: "b" })).toBeUndefined();
    expect(validateTemplate({ id, label: "x", content: "", fixedName: "../x" })?.fixedName).toBeUndefined();
    const all = allTemplates("astro, vue", [t!]);
    expect(matchTemplateForName(all, "index.astro")?.id).toBe(id);
    expect(all.filter((x) => x.extension === "astro").length).toBe(1);
    expect(upsertTemplate([t!], { ...t!, label: "Renamed" })[0].label).toBe("Renamed");
  });
});

describe("project templates", () => {
  it("derives safe variables", () => {
    expect(scaffoldVariables("Mein Café App!", new Date(2026, 0, 2))).toEqual({
      project: "Mein Café App!",
      slug: "mein-cafe-app",
      module: "mein_cafe_app",
      year: "2026",
      date: "2026-01-02",
    });
    expect(scaffoldVariables("2048 game").module).toBe("_2048_game");
  });

  it("rejects unsafe relative paths", () => {
    expect(safeRelativePath("src/index.ts")).toBe("src/index.ts");
    expect(safeRelativePath("./a//b")).toBe("a/b");
    for (const bad of ["/etc/x", "../x", "a/../../x", "a\\b", "a:b"]) expect(safeRelativePath(bad)).toBeUndefined();
  });

  it("creates every built-in template", async () => {
    const dir = await tempDir();
    for (const scaffold of BUILT_IN_SCAFFOLDS) {
      const created = await createProject(dir, `My ${scaffold.id}`, scaffold, handlers().handlers);
      expect(created.result.status).toBe("created");
      expect(created.files).toBe(scaffold.files.length);
    }
    expect(await readFile(join(dir, "My python/src/my_python/__init__.py"), "utf8")).toContain('"""My python."""');
    expect((await stat(join(dir, "My shell-tool/my-shell-tool.sh"))).mode & 0o111).toBe(0o111);
    expect((await readdir(join(dir, "My notes"))).sort()).toEqual(["Archive", "Inbox", "Index.md", "Projects"]);
  });

  it("never overwrites an existing project and removes a half-made one", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "app"));
    await writeFile(join(dir, "app/keep.txt"), "mine");
    const made = await createProject(dir, "app", BUILT_IN_SCAFFOLDS[0], handlers().handlers);
    expect(made.result.path).toBe(join(dir, "app 2"));
    expect(await readFile(join(dir, "app/keep.txt"), "utf8")).toBe("mine");
    const broken = {
      ...BUILT_IN_SCAFFOLDS[0],
      files: [
        { path: "ok.txt", content: "" },
        { path: "../escape.txt", content: "" },
      ],
    };
    await expect(createProject(dir, "broken", broken, handlers().handlers)).rejects.toMatchObject({
      code: "invalid-name",
    });
    expect((await readdir(dir)).sort()).toEqual(["app", "app 2"]);
  });

  it("initialises git when asked", async () => {
    const git = await which("git", ["/usr/bin", "/opt/homebrew/bin"]);
    if (!git) return;
    const dir = await tempDir();
    const made = await createProject(dir, "repo", BUILT_IN_SCAFFOLDS[0], handlers().handlers, { git });
    if (made.gitInitialized) {
      expect((await stat(join(made.result.path, ".git"))).isDirectory()).toBe(true);
    }
  });

  it("captures a folder as a template, skipping junk and replacing its name", async () => {
    const dir = await tempDir();
    const root = join(dir, "acme-site");
    await mkdir(join(root, "src"), { recursive: true });
    await mkdir(join(root, "node_modules/x"), { recursive: true });
    await mkdir(join(root, "empty"));
    await writeFile(join(root, "src/index.html"), "<h1>acme-site</h1>");
    await writeFile(join(root, "logo.png"), Buffer.from([0x89, 0x50, 0, 1]));
    await writeFile(join(root, "node_modules/x/i.js"), "x");
    const { scaffold, skipped } = await captureFolder(root, "Site", true);
    expect(scaffold.files).toEqual([{ path: "src/index.html", content: "<h1>{{project}}</h1>" }]);
    expect(scaffold.folders).toEqual(["empty"]);
    expect(skipped).toEqual(["logo.png (binary)", "node_modules/"]);
    expect(validateScaffold(scaffold)).toEqual({ ...scaffold, description: scaffold.description });
    const made = await createProject(dir, "beta", scaffold, handlers().handlers);
    expect(await readFile(join(made.result.path, "src/index.html"), "utf8")).toBe("<h1>beta</h1>");
  });
});

describe("workflows", () => {
  it("chains resize and metadata removal, removing the intermediate file", async () => {
    const dir = await tempDir();
    await png(join(dir, "shot.png"), 64);
    const wf = {
      ...newWorkflow("Web"),
      steps: [
        { type: "convert" as const, conversionId: "image:resize", maxDimension: 32 },
        { type: "convert" as const, conversionId: "image:strip-metadata" },
      ],
    };
    const result = await runWorkflow([join(dir, "shot.png")], wf, { caps, handlers: handlers().handlers, quality: 80 });
    expect(result.paths).toEqual([join(dir, "shot (32px) (no metadata).png")]);
    expect(result.removedIntermediates).toBe(1);
    expect((await readdir(dir)).sort()).toEqual(["shot (32px) (no metadata).png", "shot.png"]);
    expect(result.records.map((r) => r.type)).toEqual(["convert", "convert"]);
  });

  it("renames, compresses and moves, passing unsupported files through", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "out"));
    await writeFile(join(dir, "a.txt"), "a");
    await writeFile(join(dir, "b.txt"), "b");
    const wf = {
      ...newWorkflow("Pack"),
      removeIntermediates: false,
      steps: [
        { type: "convert" as const, conversionId: "image:png" },
        { type: "rename" as const, rules: { ...DEFAULT_RULES, prefix: "2026-" } },
        { type: "compress" as const },
        { type: "move" as const, destination: join(dir, "out") },
      ],
    };
    const result = await runWorkflow([join(dir, "a.txt"), join(dir, "b.txt")], wf, {
      caps,
      handlers: handlers().handlers,
      quality: 80,
    });
    expect(result.notes[0]).toMatch(/2 skipped: this step doesn't take TXT files/);
    expect(result.paths).toEqual([join(dir, "out/Archive.zip")]);
    expect((await readdir(dir)).sort()).toEqual(["2026-a.txt", "2026-b.txt", "out"]);
    expect(result.records.map((r) => r.type)).toEqual(["rename", "compress", "move"]);
  });

  it("validates stored workflows", () => {
    const wf = {
      ...newWorkflow("x"),
      steps: [
        { type: "copy", destination: "/tmp" },
        { type: "convert", conversionId: "image:png" },
      ],
    };
    expect(validateWorkflow(wf)).toBeDefined();
    expect(validateWorkflow({ ...wf, steps: [{ type: "copy", destination: "relative" }] })).toBeUndefined();
    expect(validateWorkflow({ ...wf, steps: [{ type: "convert", conversionId: "rm -rf" }] })).toBeUndefined();
    expect(validateWorkflow({ ...wf, steps: [{ type: "rename", rules: { prefix: 3 } }] })).toBeUndefined();
    expect(describeStep({ type: "convert", conversionId: "image:resize", maxDimension: 800 })).toBe("Resize to 800 px");
  });
});

describe("settings import and export", () => {
  it("round-trips, validates and merges", () => {
    const template = validateTemplate({ id: newTemplateId(), label: "T", content: "x", extension: "tt" })!;
    const workflow = { ...newWorkflow("W"), steps: [{ type: "compress" as const }] };
    const text = serializeBundle({
      templates: [template],
      scaffolds: [],
      workflows: [workflow],
      favoriteFolders: [{ path: "/Users/me/Work" }],
      typeUsage: { favorites: ["md"], recents: [] },
      organizeRules: [],
    });
    const parsed = parseBundle(text);
    expect(parsed.dropped).toBe(0);
    expect(bundleSummary(parsed.parts)).toBe(
      "1 file template, 0 project templates, 1 workflow, 0 organize rules, 1 favorite folder",
    );

    const current = {
      templates: [],
      scaffolds: [],
      workflows: [],
      favoriteFolders: [{ path: "/a" }],
      typeUsage: { favorites: ["ts"], recents: ["ts"] },
      organizeRules: [],
    };
    const merged = combine(current, parsed.parts, "merge");
    expect(merged.favoriteFolders.map((f) => f.path)).toEqual(["/a", "/Users/me/Work"]);
    expect(merged.typeUsage.favorites).toEqual(["ts", "md"]);
    expect(combine(current, parsed.parts, "replace").favoriteFolders).toEqual([{ path: "/Users/me/Work" }]);
  });

  it("rejects foreign files and drops bad entries", () => {
    expect(() => parseBundle("{}")).toThrow(/settings file/);
    expect(() => parseBundle("nope")).toThrow(/settings file/);
    expect(() => parseBundle('{"app":"file-kit","format":1,"x":{"__proto__":{}}}')).toThrow(/unsafe/);
    const parsed = parseBundle(
      JSON.stringify({
        app: "file-kit",
        format: 1,
        templates: [{ id: "bad" }],
        workflows: [],
        favoriteFolders: ["rel"],
      }),
    );
    expect(parsed.dropped).toBe(2);
  });
});

describe("project template text format", () => {
  it("parses files, executables, folders and escaped markers", async () => {
    const { parseScaffoldText, formatScaffoldText, SCAFFOLD_TEXT_EXAMPLE } =
      await import("../../src/lib/scaffold/text");
    const parsed = parseScaffoldText(SCAFFOLD_TEXT_EXAMPLE);
    expect(parsed.files.map((f) => f.path)).toEqual(["README.md", "src/main.ts", "scripts/setup.sh"]);
    expect(parsed.files[2].executable).toBe(true);
    expect(parsed.folders).toEqual(["assets"]);
    const tricky = [{ path: "notes.md", content: "--- not a marker\nend\n" }];
    expect(parseScaffoldText(formatScaffoldText(tricky)).files).toEqual(tricky);
    expect(parseScaffoldText(formatScaffoldText(parsed.files, parsed.folders))).toEqual(parsed);
    expect(() => parseScaffoldText("hello")).toThrow(/start each file/);
    expect(() => parseScaffoldText("--- ../evil\nx")).toThrow(/valid file path/);
    expect(() => parseScaffoldText("--- a\n--- a\n")).toThrow(/twice/);
  });
});

describe("backups and shared collections", () => {
  it("round-trips extras and history, and marks collections", async () => {
    const { collectionParts } = await import("../../src/lib/settings/bundle");
    const wfl = { ...newWorkflow("Share me"), steps: [{ type: "compress" as const }] };
    const base = {
      templates: [],
      scaffolds: [],
      workflows: [wfl],
      favoriteFolders: [{ path: "/fav" }],
      typeUsage: { favorites: ["md"], recents: [] },
      organizeRules: [],
    };
    const op = {
      id: "op1",
      type: "create-file" as const,
      label: "x",
      timestamp: 5,
      status: "completed" as const,
      undoable: true,
      items: [],
    };
    const full = {
      ...base,
      extras: {
        recentDestinations: ["/r"],
        recentTags: ["Red"],
        home: { pinned: ["cmd:new-file"], recent: [], onboarded: true },
        journal: [op],
        runs: [],
      },
    };
    const back = parseBundle(serializeBundle(full));
    expect(back.parts.extras).toMatchObject({
      recentDestinations: ["/r"],
      recentTags: ["Red"],
      home: { pinned: ["cmd:new-file"] },
    });
    expect(back.parts.extras?.journal?.[0].id).toBe("op1");

    const shared = parseBundle(serializeBundle(collectionParts(full, "workflows"), new Date(), "workflows"));
    expect(shared.collection).toBe("workflows");
    expect(shared.parts.workflows.map((w) => w.name)).toEqual(["Share me"]);
    expect(shared.parts.favoriteFolders).toEqual([]);

    const merged = combine({ ...base, extras: { journal: [{ ...op, id: "op0", timestamp: 1 }] } }, back.parts, "merge");
    expect(merged.extras?.journal?.map((o) => o.id)).toEqual(["op1", "op0"]);
    expect(merged.extras?.home?.onboarded).toBe(true);
  });
});
