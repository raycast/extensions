import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyChanges,
  detectFormatting,
  getAt,
  listBackups,
  parseConfigText,
  readConfigFile,
  restoreBackup,
  updateConfigFile,
  writeConfigFile,
} from "../src/lib/config-file";
import { fixtureText, tempDir } from "./helpers";

describe("parseConfigText", () => {
  it("accepts comments and trailing commas", () => {
    const { data, errors } = parseConfigText('{\n  // hi\n  "a": 1,\n}');
    expect(errors).toEqual([]);
    expect(data).toEqual({ a: 1 });
  });

  it("reports syntax errors", () => {
    expect(parseConfigText('{"a": }').errors.length).toBeGreaterThan(0);
  });

  it("rejects a non-object root", () => {
    expect(parseConfigText("[1]").errors[0].message).toBe("RootIsNotAnObject");
  });
});

describe("applyChanges", () => {
  it("keeps comments and untouched keys", () => {
    const text = fixtureText("v1-config.jsonc");
    const result = applyChanges(text, [{ path: ["update"], value: "notify" }]);
    expect(result).toContain("// Old-style (V1) config");
    expect(result).toContain('"autoupdate": true');
    expect(parseConfigText(result).data.update).toBe("notify");
  });

  it("creates missing parents and removes values", () => {
    let text = applyChanges("{}\n", [{ path: ["mcp", "servers", "x"], value: { type: "remote", url: "https://x" } }]);
    expect(getAt(parseConfigText(text).data, ["mcp", "servers", "x", "url"])).toBe("https://x");
    text = applyChanges(text, [{ path: ["mcp", "servers", "x"], value: undefined }]);
    expect(parseConfigText(text).data).toEqual({ mcp: { servers: {} } });
    expect(text.endsWith("\n")).toBe(true);
  });

  it("starts from an empty document", () => {
    expect(parseConfigText(applyChanges("", [{ path: ["model"], value: "a/b" }])).data).toEqual({ model: "a/b" });
  });

  it("matches the file's indentation", () => {
    expect(detectFormatting('{\n    "a": 1\n}')).toMatchObject({ insertSpaces: true, tabSize: 4 });
    expect(detectFormatting('{\n\t"a": 1\n}')).toMatchObject({ insertSpaces: false });
    const result = applyChanges('{\n    "a": 1\n}\n', [{ path: ["b"], value: 2 }]);
    expect(result).toContain('\n    "b": 2');
  });
});

describe("writeConfigFile", () => {
  it("writes atomically, backs up the previous content and lists backups", async () => {
    const dir = tempDir();
    const file = path.join(dir, "opencode.json");
    const backupDir = path.join(dir, "backups");
    fs.writeFileSync(file, '{ "a": 1 }\n');

    const result = await writeConfigFile(file, '{ "a": 2 }\n', { backupDir });
    expect(result.changed).toBe(true);
    expect(fs.readFileSync(file, "utf8")).toBe('{ "a": 2 }\n');
    expect(fs.readFileSync(result.backupPath!, "utf8")).toBe('{ "a": 1 }\n');
    expect(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp"))).toEqual([]);

    const backups = await listBackups(file, backupDir);
    expect(backups).toHaveLength(1);

    await restoreBackup(backups[0].path, file, { backupDir });
    expect(fs.readFileSync(file, "utf8")).toBe('{ "a": 1 }\n');
    expect(await listBackups(file, backupDir)).toHaveLength(2);
  });

  it("skips writing identical content", async () => {
    const dir = tempDir();
    const file = path.join(dir, "opencode.json");
    fs.writeFileSync(file, "{}\n");
    const result = await writeConfigFile(file, "{}\n", { backupDir: path.join(dir, "b") });
    expect(result).toMatchObject({ changed: false });
  });

  it("refuses to write invalid JSONC", async () => {
    const dir = tempDir();
    await expect(writeConfigFile(path.join(dir, "x.json"), '{"a":', { backupDir: dir })).rejects.toThrow(
      /not valid JSONC/,
    );
  });

  it("writes through symlinks instead of replacing them", async () => {
    const dir = tempDir();
    const real = path.join(dir, "dotfiles", "opencode.json");
    fs.mkdirSync(path.dirname(real));
    fs.writeFileSync(real, "{}\n");
    const link = path.join(dir, "opencode.json");
    fs.symlinkSync(real, link);

    await writeConfigFile(link, '{ "a": 1 }\n', { backupDir: path.join(dir, "b") });
    expect(fs.lstatSync(link).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(real, "utf8")).toBe('{ "a": 1 }\n');
  });

  it("keeps only the newest backups", async () => {
    const dir = tempDir();
    const file = path.join(dir, "opencode.json");
    const backupDir = path.join(dir, "b");
    fs.writeFileSync(file, "{}\n");
    for (let i = 0; i < 5; i++) {
      await writeConfigFile(file, `{ "n": ${i} }\n`, {
        backupDir,
        keepBackups: 3,
        now: new Date(Date.UTC(2026, 0, 1, 0, 0, i)),
      });
    }
    const backups = await listBackups(file, backupDir);
    expect(backups).toHaveLength(3);
    expect(fs.readFileSync(backups[0].path, "utf8")).toBe('{ "n": 3 }\n');
  });
});

describe("file permissions", () => {
  it("keeps a private file private, and backs it up privately", async () => {
    const dir = tempDir();
    const file = path.join(dir, "opencode.json");
    fs.writeFileSync(file, '{ "a": 1 }\n', { mode: 0o600 });
    fs.chmodSync(file, 0o600);
    const result = await updateConfigFile(file, [{ path: ["a"], value: 2 }], { backupDir: path.join(dir, "b") });
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(fs.statSync(result.backupPath!).mode & 0o777).toBe(0o600);
    expect(fs.readdirSync(dir).filter((f) => f.endsWith(".tmp"))).toEqual([]);
  });

  it("keeps a shared file's permissions", async () => {
    const dir = tempDir();
    const file = path.join(dir, "opencode.json");
    fs.writeFileSync(file, '{ "a": 1 }\n');
    fs.chmodSync(file, 0o644);
    await updateConfigFile(file, [{ path: ["a"], value: 2 }], { backupDir: path.join(dir, "b") });
    expect(fs.statSync(file).mode & 0o777).toBe(0o644);
  });
});

describe("updateConfigFile", () => {
  it("creates a new file with $schema", async () => {
    const dir = tempDir();
    const file = path.join(dir, ".opencode", "opencode.json");
    await updateConfigFile(file, [{ path: ["model"], value: "a/b" }], { backupDir: path.join(dir, "b") });
    const doc = await readConfigFile(file);
    expect(doc.data).toEqual({ $schema: "https://opencode.ai/config.json", model: "a/b" });
  });

  it("refuses to edit a file with syntax errors", async () => {
    const dir = tempDir();
    const file = path.join(dir, "opencode.json");
    fs.writeFileSync(file, '{ "a": ');
    await expect(updateConfigFile(file, [{ path: ["b"], value: 1 }], { backupDir: dir })).rejects.toThrow(
      /syntax errors/,
    );
  });
});
