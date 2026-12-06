import { describe, expect, it } from "vitest";
import { planQuickFile } from "../../src/lib/templates/quick";
import {
  allTemplates,
  BUILT_IN_TEMPLATES,
  customTemplates,
  defaultNameFor,
  findTemplate,
  matchTemplateForName,
} from "../../src/lib/templates/registry";
import { renderTemplate } from "../../src/lib/templates/render";
import { pushRecent, toggleFavorite, typeUsageSpec } from "../../src/lib/templates/usage";
import { decodeDocument } from "../../src/lib/storage/versioned";
import { validateFileName } from "../../src/lib/validation/filename";
import type { FileTemplate } from "../../src/lib/templates/types";

const templates = allTemplates();
const get = (id: string) => findTemplate(templates, id) as FileTemplate;

describe("registry", () => {
  it("has unique ids and valid default names", () => {
    expect(new Set(BUILT_IN_TEMPLATES.map((t) => t.id)).size).toBe(BUILT_IN_TEMPLATES.length);
    for (const t of BUILT_IN_TEMPLATES) {
      expect(validateFileName(defaultNameFor(t, "untitled")).ok, t.id).toBe(true);
      expect(Boolean(t.extension) && Boolean(t.fixedName), `${t.id} has both extension and fixedName`).toBe(false);
    }
  });

  it("renders every template without leftover placeholders", () => {
    const now = new Date(2026, 0, 5);
    for (const t of BUILT_IN_TEMPLATES) {
      const out = renderTemplate(t.content, {
        fileName: defaultNameFor(t, "untitled"),
        folderPath: "/x/My Project",
        now,
      });
      expect(out, t.id).not.toMatch(/\{\{\w+\}\}/);
    }
    expect(renderTemplate(get("license").content, { fileName: "LICENSE", folderPath: "/", now })).toContain(
      "Copyright (c) 2026",
    );
    expect(renderTemplate(get("readme").content, { fileName: "README.md", folderPath: "/x/My Project", now })).toBe(
      "# My Project\n\n",
    );
  });

  it("keeps exact names for fixed-name templates", () => {
    expect(defaultNameFor(get("dockerfile"), "untitled")).toBe("Dockerfile");
    expect(defaultNameFor(get("gitignore"), "untitled")).toBe(".gitignore");
    expect(defaultNameFor(get("readme"), "untitled")).toBe("README.md");
    expect(defaultNameFor(get("ts"), "notes")).toBe("notes.ts");
    expect(defaultNameFor(get("empty"), "untitled")).toBe("untitled");
  });

  it("marks only shell scripts executable", () => {
    expect(BUILT_IN_TEMPLATES.filter((t) => t.executable).map((t) => t.id)).toEqual(["sh"]);
  });

  it("matches typed names by exact name, then extension", () => {
    expect(matchTemplateForName(templates, "dockerfile")?.id).toBe("dockerfile");
    expect(matchTemplateForName(templates, "README.md")?.id).toBe("readme");
    expect(matchTemplateForName(templates, "notes.MD")?.id).toBe("md");
    expect(matchTemplateForName(templates, "ci.yml")?.id).toBe("yaml");
    expect(matchTemplateForName(templates, "x.unknown")).toBeUndefined();
    expect(matchTemplateForName(templates, "notes")).toBeUndefined();
  });

  it("adds custom extensions and ignores duplicates or junk", () => {
    const custom = customTemplates(" astro, .vue, json, ../evil, vue, Lua ");
    expect(custom.map((t) => t.extension)).toEqual(["astro", "vue", "lua"]);
  });
});

describe("planQuickFile", () => {
  const txt = get("txt");
  it.each([
    ["", "untitled.txt", "txt"],
    ["notes.md", "notes.md", "md"],
    ["notes", "notes.txt", "txt"],
    ["Dockerfile", "Dockerfile", "dockerfile"],
    [".env", ".env", "env"],
    [".prettierrc", ".prettierrc", undefined],
    ["data.parquet", "data.parquet", undefined],
  ])("%j → %s", (typed, name, id) => {
    const plan = planQuickFile(typed, templates, txt, "untitled");
    expect(plan.name).toBe(name);
    expect(plan.template?.id).toBe(id);
  });

  it("uses the default type's extension", () => {
    expect(planQuickFile("api", templates, get("ts"), "untitled").name).toBe("api.ts");
  });
});

describe("type usage", () => {
  it("keeps the last five recents, newest first, without duplicates", () => {
    let usage = typeUsageSpec.fallback();
    for (const id of ["a", "b", "c", "d", "e", "f", "b"]) {
      usage = pushRecent(usage, id);
    }
    expect(usage.recents).toEqual(["b", "f", "e", "d", "c"]);
  });

  it("toggles favorites", () => {
    const on = toggleFavorite(typeUsageSpec.fallback(), "md");
    expect(on.favorites).toEqual(["md"]);
    expect(toggleFavorite(on, "md").favorites).toEqual([]);
  });

  it("cleans stored data", () => {
    const raw = JSON.stringify({
      version: 1,
      data: { favorites: ["md", 3, "md", "BAD ID"], recents: "x", defaultType: "ts" },
    });
    expect(decodeDocument(raw, typeUsageSpec)).toEqual({ favorites: ["md"], recents: [], defaultType: "ts" });
  });
});
