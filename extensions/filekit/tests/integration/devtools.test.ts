import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { diffLines, splitLines, unifiedDiff } from "../../src/lib/dev/diff";
import { envExample, parseEnv, redact } from "../../src/lib/dev/env";
import { IgnoreMatcher } from "../../src/lib/dev/ignore";
import { inspectProject, readDependencies } from "../../src/lib/dev/inspect";
import { detectFromBytes, detectFileType } from "../../src/lib/dev/magic";
import { buildManifest, parseManifest, verifyManifest } from "../../src/lib/dev/manifest";
import { pruneBackups, replaceContents } from "../../src/lib/dev/replace";
import { buildMatcher, searchFiles } from "../../src/lib/dev/search";
import {
  formatJson,
  formatXml,
  formatYaml,
  minifyJson,
  sortJsonKeys,
  validateJson,
  validateXml,
  validateYaml,
} from "../../src/lib/dev/structured";
import {
  base64Decode,
  base64Encode,
  detectEncoding,
  detectLineEnding,
  splitByLines,
  textStats,
  transformText,
} from "../../src/lib/dev/text";
import { directoryTree } from "../../src/lib/dev/tree";
import { fingerprint } from "../../src/lib/filesystem/stat";
import { createJournal } from "../../src/lib/operations/journal";
import { undoOperation } from "../../src/lib/operations/undo";
import { createMemoryStore } from "../../src/lib/storage/versioned";
import { fakeTrash, tempDir } from "../helpers";

describe("structured data", () => {
  it("formats, minifies, sorts and validates JSON with positions", () => {
    expect(formatJson('{"b":1,"a":[1,2]}')).toBe('{\n  "b": 1,\n  "a": [\n    1,\n    2\n  ]\n}\n');
    expect(minifyJson('{ "a" : 1 }')).toBe('{"a":1}');
    expect(sortJsonKeys('{"b":1,"a":{"d":1,"c":2}}')).toBe('{\n  "a": {\n    "c": 2,\n    "d": 1\n  },\n  "b": 1\n}\n');
    expect(validateJson('{"a":1}')).toEqual({ ok: true });
    const bad = validateJson('{\n  "a": 1,\n  "b": }');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.issues[0].line).toBe(3);
  });

  it("formats and validates YAML", () => {
    expect(formatYaml("a:   1\nb: [1,2]\n")).toBe("a: 1\nb: [ 1, 2 ]\n");
    const bad = validateYaml("a: [1,\nb: 2");
    expect(bad.ok).toBe(false);
  });

  it("validates and formats XML", () => {
    expect(validateXml('<?xml version="1.0"?><a x="1"><b>t</b><c/></a>')).toEqual({ ok: true });
    expect(formatXml("<a><b>text</b><c><d/></c><e></e></a>")).toBe(
      "<a>\n  <b>text</b>\n  <c>\n    <d/>\n  </c>\n  <e></e>\n</a>\n",
    );
    const mismatch = validateXml("<a>\n<b></a>");
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) expect(mismatch.issues[0]).toMatchObject({ message: "Expected </b> but found </a>", line: 2 });
    expect(validateXml("<a></a><b></b>").ok).toBe(false);
    expect(validateXml("<a>1 < 2</a>").ok).toBe(false);
    expect(validateXml("<a><!-- <b> --><![CDATA[ <x> ]]></a>")).toEqual({ ok: true });
  });
});

describe("diff", () => {
  it("diffs lines minimally and renders unified hunks", () => {
    const ops = diffLines(["a", "b", "c"], ["a", "x", "c"]);
    expect(ops.map((o) => `${o.type[0]}${o.line}`)).toEqual(["ea", "db", "ix", "ec"]);
    const { text, summary } = unifiedDiff(
      "1\n2\n3\n4\n5\n6\n7\n8\n9\n",
      "1\n2\n3\n4\nFIVE\n6\n7\n8\n9\n10\n",
      "old",
      "new",
      1,
    );
    expect(summary).toEqual({ added: 2, removed: 1, identical: false });
    expect(text).toBe("--- old\n+++ new\n@@ -4,3 +4,3 @@\n 4\n-5\n+FIVE\n 6\n@@ -9,1 +9,2 @@\n 9\n+10\n");
    expect(unifiedDiff("same\n", "same\r\n").summary.identical).toBe(true);
    expect(splitLines("a\nb\n")).toEqual(["a", "b"]);
  });

  it("handles completely different and empty inputs", () => {
    expect(unifiedDiff("", "a\nb\n").summary).toEqual({ added: 2, removed: 0, identical: false });
    expect(unifiedDiff("a\n", "").summary).toEqual({ added: 0, removed: 1, identical: false });
  });
});

describe("gitignore, tree and search", () => {
  it("matches gitignore patterns", () => {
    const ig = new IgnoreMatcher(["*.log", "/secret", "build/", "!keep.log", "docs/**/*.tmp", "# comment", ""], true);
    expect(ig.ignores("a.log", false)).toBe(true);
    expect(ig.ignores("x/a.log", false)).toBe(true);
    expect(ig.ignores("keep.log", false)).toBe(false);
    expect(ig.ignores("secret", false)).toBe(true);
    expect(ig.ignores("x/secret", false)).toBe(false);
    expect(ig.ignores("build", true)).toBe(true);
    expect(ig.ignores("build", false)).toBe(false);
    expect(ig.ignores("dist", false)).toBe(false);
    expect(ig.ignores("dist", true)).toBe(true);
    expect(ig.ignores("docs/a/b/c.tmp", false)).toBe(true);
    expect(ig.ignores("node_modules", true)).toBe(true);
    expect(ig.ignores("src/index.ts", false)).toBe(false);
  });

  it("draws a tree that respects .gitignore and searches text files", async () => {
    const root = await tempDir();
    await mkdir(join(root, "src/lib"), { recursive: true });
    await mkdir(join(root, "node_modules/x"), { recursive: true });
    await mkdir(join(root, "dist"));
    await writeFile(join(root, ".gitignore"), "*.log\n");
    await writeFile(join(root, "src/index.ts"), "const a = 1;\n// TODO: fix\n");
    await writeFile(join(root, "src/lib/util.ts"), "export const todo = 2; // todo later\n");
    await writeFile(join(root, "debug.log"), "TODO in log\n");
    await writeFile(join(root, "node_modules/x/i.js"), "TODO\n");
    await writeFile(join(root, "bin.dat"), Buffer.from([0, 1, 2, 84, 79, 68, 79]));
    await writeFile(join(root, "README.md"), "# Readme\n");
    const tree = await directoryTree(root);
    expect(tree.text.split("\n").slice(1, 8)).toEqual([
      "├── src/",
      "│   ├── lib/",
      "│   │   └── util.ts",
      "│   └── index.ts",
      "├── .gitignore",
      "├── bin.dat",
      "└── README.md",
    ]);
    expect(tree).toMatchObject({ files: 5, folders: 2 });

    const r = await searchFiles([root], "todo");
    expect(r.hits.map((h) => `${h.path.slice(root.length + 1)}:${h.line}:${h.column}`).sort()).toEqual([
      "src/index.ts:2:4",
      "src/lib/util.ts:1:14",
    ]);
    expect((await searchFiles([root], "TODO", { caseSensitive: true })).hits.length).toBe(1);
    expect((await searchFiles([root], "t.do", { regex: true, wholeWord: true })).hits.length).toBe(2);
    expect(buildMatcher("a.b", {}).test("axb")).toBe(false);
  });
});

describe("text transforms", () => {
  it("detects encodings and line endings", () => {
    expect(detectEncoding(Buffer.from("abc"))).toBe("ascii");
    expect(detectEncoding(Buffer.from("café"))).toBe("utf-8");
    expect(detectEncoding(Buffer.from([0xef, 0xbb, 0xbf, 0x61]))).toBe("utf-8-bom");
    expect(detectEncoding(Buffer.from([0xff, 0xfe, 0x61, 0x00]))).toBe("utf-16le");
    expect(detectEncoding(Buffer.from([0x63, 0x61, 0x66, 0xe9]))).toBe("latin-1 (guess)");
    expect(detectLineEnding("a\r\nb\r\n")).toBe("crlf");
    expect(detectLineEnding("a\nb\r\n")).toBe("mixed");
  });

  it("counts and transforms", () => {
    expect(textStats(Buffer.from("hello world\nsecond line  \n"))).toMatchObject({
      lines: 2,
      words: 4,
      characters: 26,
      lineEnding: "lf",
      trailingWhitespaceLines: 1,
    });
    expect(transformText(Buffer.from("a\r\nb\r\n"), "to-lf").toString()).toBe("a\nb\n");
    expect(transformText(Buffer.from("a\nb"), "to-crlf").toString()).toBe("a\r\nb");
    expect(transformText(Buffer.from("a  \nb\t\n"), "trim-trailing").toString()).toBe("a\nb\n");
    expect(transformText(Buffer.from([0xef, 0xbb, 0xbf, 0x61]), "strip-bom")).toEqual(Buffer.from("a"));
    expect(transformText(Buffer.from([0xef, 0xbb, 0xbf, 0x61, 0x0d, 0x0a]), "to-lf")).toEqual(
      Buffer.from([0xef, 0xbb, 0xbf, 0x61, 0x0a]),
    );
    expect(transformText(Buffer.from([0x63, 0x61, 0x66, 0xe9]), "to-utf8").toString()).toBe("café");
    expect(transformText(Buffer.from("a"), "ensure-final-newline").toString()).toBe("a\n");
    expect(splitByLines("1\n2\n3\n", 2)).toEqual(["1\n2\n", "3\n"]);
  });

  it("encodes and decodes Base64, including URL-safe and data URLs", () => {
    expect(base64Encode(Buffer.from("hello"))).toBe("aGVsbG8=");
    expect(base64Decode("aGVsbG8=").toString()).toBe("hello");
    expect(base64Decode("data:text/plain;base64,aGVsbG8=").toString()).toBe("hello");
    expect(base64Decode("-_8").toString("hex")).toBe("fbff");
    expect(() => base64Decode("not base64!")).toThrow();
  });
});

describe("project inspector and env", () => {
  it("counts languages and reads dependencies", async () => {
    const root = await tempDir();
    await mkdir(join(root, "src"));
    await writeFile(join(root, "src/a.ts"), "1\n2\n3\n");
    await writeFile(join(root, "src/b.py"), "x = 1\n");
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({ dependencies: { react: "1" }, devDependencies: { vitest: "1" } }),
    );
    await writeFile(join(root, "go.mod"), "module x\n\nrequire (\n\tgithub.com/a/b v1.0.0\n)\n");
    await writeFile(join(root, "Cargo.toml"), '[dependencies]\nserde = "1"\n[dev-dependencies]\ntokio = "1"\n');
    await writeFile(join(root, "pyproject.toml"), '[project]\ndependencies = ["requests>=2", "rich"]\n');
    const report = await inspectProject(root);
    const byLang = Object.fromEntries(report.languages.map((l) => [l.language, l.lines]));
    expect(byLang).toEqual({ TypeScript: 3, Python: 1, JSON: 1, TOML: 6 });
    expect(report.languages[0].language).toBe("TOML");
    const deps = await readDependencies(root);
    expect(deps.find((d) => d.source === "package.json")).toEqual({
      source: "package.json",
      runtime: ["react"],
      dev: ["vitest"],
    });
    expect(deps.find((d) => d.source === "go.mod")?.runtime).toEqual(["github.com/a/b"]);
    expect(deps.find((d) => d.source === "Cargo.toml")).toMatchObject({ runtime: ["serde"], dev: ["tokio"] });
    expect(deps.find((d) => d.source === "pyproject.toml")?.runtime).toEqual(["requests", "rich"]);
  });

  it("parses .env files without exposing values", () => {
    const { entries, invalidLines } = parseEnv(
      '# c\nexport API_KEY="abc123"\nNAME=Ada # comment\nEMPTY=\nNAME=dup\nnot a line\n',
    );
    expect(entries.map((e) => [e.key, e.value, e.sensitive, e.duplicate])).toEqual([
      ["API_KEY", "abc123", true, false],
      ["NAME", "Ada", false, false],
      ["EMPTY", "", false, false],
      ["NAME", "dup", false, true],
    ]);
    expect(invalidLines).toEqual([6]);
    expect(redact(entries[0])).toBe("•••••••• (6 chars)");
    expect(redact(entries[1])).not.toContain("da");
    expect(envExample("A=1\n# keep\nexport B='x'\n")).toBe("A=\n# keep\nexport B=\n");
  });
});

describe("manifests, magic bytes and in-place edits", () => {
  it("builds and verifies SHA256SUMS", async () => {
    const root = await tempDir();
    await mkdir(join(root, "sub"));
    await writeFile(join(root, "a.txt"), "a");
    await writeFile(join(root, "sub/b.txt"), "b");
    const text = await buildManifest(root, [root]);
    expect(parseManifest(text).map((l) => l.path)).toEqual(["a.txt", "sub/b.txt"]);
    await writeFile(join(root, "SHA256SUMS"), `${text}${"0".repeat(64)}  ../escape\n`);
    await writeFile(join(root, "sub/b.txt"), "changed");
    const result = await verifyManifest(join(root, "SHA256SUMS"));
    expect(result.map((r) => r.status)).toEqual(["ok", "changed", "unsafe"]);
  });

  it("detects types from content and flags mismatched extensions", async () => {
    expect(detectFromBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0]), "png")).toEqual({
      label: "PNG image",
      extensionMatches: true,
    });
    expect(detectFromBytes(Buffer.from("%PDF-1.7"), "jpg")).toEqual({ label: "PDF document", extensionMatches: false });
    expect(detectFromBytes(Buffer.from("#!/bin/sh\necho"), "")).toMatchObject({ label: "Script (/bin/sh)" });
    const dir = await tempDir();
    await writeFile(join(dir, "x.zip"), Buffer.from([0x50, 0x4b, 0x03, 0x04, 0]));
    expect((await detectFileType(join(dir, "x.zip"), "zip")).extensionMatches).toBe(true);
  });

  it("replaces contents with a backup that Undo restores", async () => {
    const dir = await tempDir();
    const backups = join(dir, ".backups");
    const file = join(dir, "data.json");
    await writeFile(file, '{"a":1}', { mode: 0o640 });
    const { backupPath } = await replaceContents(file, formatJson('{"a":1}'), backups);
    expect(await readFile(file, "utf8")).toBe('{\n  "a": 1\n}\n');
    expect((await stat(file)).mode & 0o777).toBe(0o640);
    expect(await readFile(backupPath, "utf8")).toBe('{"a":1}');
    const op = (await createJournal(createMemoryStore(), { enabled: true, maxEntries: 10 }).record({
      type: "edit",
      label: "Formatted",
      items: [{ path: file, backupPath, fingerprint: (await fingerprint(file))! }],
    }))!;
    const t = fakeTrash();
    expect((await undoOperation(op, t.trash)).status).toBe("undone");
    expect(await readFile(file, "utf8")).toBe('{"a":1}');
    expect(await pruneBackups(backups, 30, Date.now() + 31 * 86_400_000)).toBe(1);
  });
});
