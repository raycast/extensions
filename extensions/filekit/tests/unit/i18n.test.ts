import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { en, placeholders, setLanguage, t } from "../../src/lib/i18n/strings";

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sources(join(dir, e.name))
      : /\.tsx?$/.test(e.name)
        ? [readFileSync(join(dir, e.name), "utf8")]
        : [],
  );
}

describe("translation groundwork", () => {
  it("fills placeholders and falls back to English", () => {
    expect(t("task.created", { what: "“a.pdf”" })).toBe("Created “a.pdf”");
    expect(t("error.missing", {})).toBe("{dir} no longer exists");
    setLanguage("xx-YY");
    expect(t("task.cancelled")).toBe("Cancelled");
    setLanguage("en");
    expect(placeholders(en["storage.damaged.message"])).toEqual(["key", "key", "reason"]);
  });

  it("every key used in the code exists", () => {
    const used = new Set(
      sources(join(__dirname, "../../src")).flatMap((s) => [...s.matchAll(/\bt\("([\w.-]+)"/g)].map((m) => m[1])),
    );
    expect([...used].filter((k) => !(k in en))).toEqual([]);
    expect(used.size).toBeGreaterThan(5);
  });
});
