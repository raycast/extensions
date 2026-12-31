import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildExportFilename, validateExportFilename } from "../src/domain/exportFilename";
import { createMarkdownPreview, PREVIEW_MAX_LINES } from "../src/domain/markdownPreview";
import { decodeStoredRecord, encodeStoredRecord } from "../src/domain/recordCodec";
import { applyCheatsheetUpdate, createCheatsheetRecord } from "../src/domain/records";
import { createCheatsheetSearchIndex, searchCheatsheets } from "../src/domain/search";
import { RECORD_SCHEMA_VERSION, type Cheatsheet } from "../src/domain/types";
import { countCharacters, validateDraft, validateInput } from "../src/domain/validation";
import {
  ExportTargetExistsError,
  overwriteMarkdownExport,
  prepareExportTarget,
  writeMarkdownExport,
} from "../src/storage/exportFile";

const FIXED_TIME = new Date("2026-01-02T03:04:05.000Z");

test("input validation trims title, description and category while preserving Markdown", () => {
  const result = validateInput({
    title: "  Git 速查  ",
    description: "  Common Git commands  ",
    category: "  git  ",
    markdown: "  # Git\n\nstatus  \n",
  });

  assert.deepEqual(result, {
    ok: true,
    draft: {
      title: "Git 速查",
      description: "Common Git commands",
      category: "git",
      markdown: "  # Git\n\nstatus  \n",
    },
  });

  assert.deepEqual(validateInput({ title: "x", description: "  ", category: "  ", markdown: "body" }), {
    ok: true,
    draft: { title: "x", description: "", category: "", markdown: "body" },
  });
});

test("input validation reports empty, oversized and malformed fields", () => {
  assert.deepEqual(validateInput({ title: " ", description: "", category: "", markdown: " \n\t" }), {
    ok: false,
    errors: {
      title: "Enter a title.",
      markdown: "Enter some Markdown.",
    },
  });

  assert.equal(countCharacters("😀文"), 2);
  assert.equal(validateInput({ title: "😀".repeat(121), description: "", category: "", markdown: "x" }).ok, false);
  assert.equal(validateInput({ title: "x", description: "😀".repeat(301), category: "", markdown: "x" }).ok, false);
  assert.equal(validateInput({ title: "x", description: "", category: "c".repeat(61), markdown: "x" }).ok, false);
});

test("draft validation enforces persistent invariants", () => {
  assert.equal(validateDraft({ title: " ok", description: "", category: "", markdown: "x" }).ok, false);
  assert.equal(validateDraft({ title: "ok", description: " desc", category: "", markdown: "x" }).ok, false);
  assert.equal(validateDraft({ title: "ok", description: "", category: "cat ", markdown: "x" }).ok, false);
  assert.deepEqual(validateDraft({ title: "ok", description: "", category: "", markdown: " " }), {
    ok: false,
    errors: { markdown: "Enter some Markdown." },
  });
});

test("records preserve creation and update semantics", () => {
  const draft = { title: "Reference", description: "Quick reference", category: "docs", markdown: "# Ref\n\nbody\n" };
  const created = createCheatsheetRecord("id-1", draft, FIXED_TIME);

  assert.deepEqual(created, {
    id: "id-1",
    schemaVersion: RECORD_SCHEMA_VERSION,
    ...draft,
    createdAt: FIXED_TIME.toISOString(),
    updatedAt: FIXED_TIME.toISOString(),
    revision: 1,
  });

  const unchanged = applyCheatsheetUpdate(created, { ...draft }, new Date("2030-01-01"));
  assert.equal(unchanged.status, "unchanged");
  assert.equal(unchanged.record, created);

  const changed = applyCheatsheetUpdate(
    created,
    { ...draft, description: "Updated description" },
    new Date("2026-02-03T04:05:06.000Z"),
  );
  assert.equal(changed.status, "updated");
  assert.equal(changed.record.revision, 2);
  assert.equal(changed.record.description, "Updated description");
  assert.equal(changed.record.createdAt, created.createdAt);
  assert.equal(changed.record.updatedAt, "2026-02-03T04:05:06.000Z");
});

test("record codec round-trips and isolates invalid values", () => {
  const record = createCheatsheetRecord(
    "id-2",
    { title: "中文", description: "说明", category: "分类", markdown: "正文\n" },
    FIXED_TIME,
  );
  const decoded = decodeStoredRecord(encodeStoredRecord(record));
  assert.deepEqual(decoded, { ok: true, record });

  const future = { ...record, schemaVersion: RECORD_SCHEMA_VERSION + 1 };
  assert.equal(decodeStoredRecord(JSON.stringify(future)).ok, false);
  assert.equal(decodeStoredRecord("{not json").ok, false);
  assert.equal(decodeStoredRecord(JSON.stringify({ ...record, unexpected: true })).ok, false);
  assert.equal(decodeStoredRecord(JSON.stringify({ ...record, markdown: " \n" })).ok, false);
  assert.equal(decodeStoredRecord(JSON.stringify({ ...record, description: " bad" })).ok, false);
  assert.equal(decodeStoredRecord(JSON.stringify({ ...record, category: " bad" })).ok, false);
  assert.equal(decodeStoredRecord(JSON.stringify({ ...record, createdAt: "not-a-date" })).ok, false);
  assert.equal(decodeStoredRecord(JSON.stringify({ ...record, revision: 0 })).ok, false);
});

test("record codec migrates schema version 1 tags into a description", () => {
  const legacy = {
    id: "legacy-1",
    schemaVersion: 1,
    title: "Legacy",
    markdown: "old body",
    tags: ["git", "shell"],
    createdAt: FIXED_TIME.toISOString(),
    updatedAt: FIXED_TIME.toISOString(),
    revision: 3,
  };

  const decoded = decodeStoredRecord(JSON.stringify(legacy));
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.record.schemaVersion, RECORD_SCHEMA_VERSION);
    assert.equal(decoded.record.description, "git, shell");
    assert.equal(decoded.record.category, "");
    assert.equal(decoded.record.revision, 3);
  }

  assert.equal(decodeStoredRecord(JSON.stringify({ ...legacy, tags: ["git", "GIT"] })).ok, false);
  assert.equal(decodeStoredRecord(JSON.stringify({ ...legacy, extra: true })).ok, false);
});

test("search covers full Markdown, description, category, multiple tokens and ranking", () => {
  const base = {
    schemaVersion: RECORD_SCHEMA_VERSION,
    description: "",
    category: "",
    createdAt: FIXED_TIME.toISOString(),
    updatedAt: FIXED_TIME.toISOString(),
    revision: 1,
  };
  const records: Cheatsheet[] = [
    { ...base, id: "body", title: "Other", markdown: "中文内容\n\nHIDDEN TAIL TOKEN" },
    { ...base, id: "description", title: "Other two", description: "Shell notes", markdown: "unrelated" },
    { ...base, id: "category", title: "Other three", category: "Shell", markdown: "unrelated" },
    { ...base, id: "title-prefix", title: "Git Guide", markdown: "guide" },
    { ...base, id: "title-exact", title: "git", markdown: "exact" },
  ];
  const index = createCheatsheetSearchIndex(records);

  assert.deepEqual(
    searchCheatsheets(index, "git").map((record) => record.id),
    ["title-exact", "title-prefix"],
  );
  assert.deepEqual(
    searchCheatsheets(index, "中文").map((record) => record.id),
    ["body"],
  );
  assert.deepEqual(
    searchCheatsheets(index, "hidden token").map((record) => record.id),
    ["body"],
  );
  assert.deepEqual(
    searchCheatsheets(index, "notes").map((record) => record.id),
    ["description"],
  );
  assert.deepEqual(
    searchCheatsheets(index, "shell").map((record) => record.id),
    ["category", "description"],
  );
  assert.equal(searchCheatsheets(index, "hidden absent").length, 0);
});

test("preview omits images, escapes HTML, filters unsafe links and preserves content", () => {
  const source = [
    "![remote image](https://example.com/a.png)",
    '<img alt="embedded" src="https://example.com/b.png">',
    '<script>alert("x")</script>',
    "[safe](https://example.com)",
    "[unsafe](javascript:alert(1))",
    "[anchor](#local)",
    "Visit https://example.com or user@example.com",
  ].join(" ");

  const preview = createMarkdownPreview(source);
  assert.equal(preview.truncated, false);
  assert.doesNotMatch(preview.markdown, /!\[|<img|<script|javascript:/iu);
  assert.match(preview.markdown, /Image omitted: remote image/u);
  assert.match(preview.markdown, /Image omitted: embedded/u);
  assert.match(preview.markdown, /&lt;script&gt;/u);
  assert.match(preview.markdown, /\[safe\]\(https:\/\/example\.com\)/u);
  assert.match(preview.markdown, /\[anchor\]\(#local\)/u);
  assert.match(preview.markdown, /https:\/\/example\.com/u);
  assert.match(preview.markdown, /user@example\.com/u);
  assert.equal(source.includes("javascript:"), true);
});

test("preview leaves tilde fences with backtick info strings untouched and escapes stray markup", () => {
  const tildeFence = "~~~ info `tick`\n<img src=\"https://example.com/a.png\">\n~~~";
  assert.equal(createMarkdownPreview(tildeFence).markdown, tildeFence);

  const strayMarkup = createMarkdownPreview("<!-- unclosed comment <div");
  assert.doesNotMatch(strayMarkup.markdown, /</u);
});

test("preview protects placeholders that also occur in the document", () => {
  const source = "RAYCAST_AUTOLINK_0__ https://example.com/path";
  const preview = createMarkdownPreview(source);
  assert.equal(preview.markdown, source);
});

test("preview truncates at configured bounds without modifying source input", () => {
  const source = Array.from({ length: PREVIEW_MAX_LINES + 3 }, (_, index) => `line ${index}`).join("\n");
  const snapshot = source;
  const preview = createMarkdownPreview(source);

  assert.equal(source, snapshot);
  assert.equal(preview.truncated, true);
  assert.match(preview.markdown, /Preview truncated/u);
  assert.match(preview.markdown, /line 0/u);
  assert.doesNotMatch(preview.markdown, /line 2002/u);
});

test("export filenames are safe, deterministic and validated for both platforms", () => {
  assert.equal(buildExportFilename("  Git / Status?  "), "Git _ Status_.md");
  assert.equal(buildExportFilename("CON"), "CON_.md");
  assert.equal(buildExportFilename("  "), "cheatsheet.md");
  assert.equal(buildExportFilename("参考.md"), "参考.md");
  assert.equal(buildExportFilename("bad\u0000name\n"), "bad_name.md");

  assert.equal(validateExportFilename("notes.md"), null);
  assert.equal(validateExportFilename("Notes.MD"), null);
  assert.equal(validateExportFilename("notes.txt"), "The file name must end with .md.");
  assert.equal(validateExportFilename(".md"), "Enter a name before the .md extension.");
  assert.equal(validateExportFilename(" .. .md"), "Enter a name before the .md extension.");
  assert.equal(validateExportFilename("folder/notes.md"), "The file name cannot contain folder separators.");
  assert.match(validateExportFilename("bad\u0000.md") ?? "", /not allowed on Windows/u);
  assert.match(validateExportFilename("CON.md") ?? "", /reserved file name/u);
  assert.match(validateExportFilename("com1.notes.md") ?? "", /reserved file name/u);
  assert.equal(validateExportFilename("notes.md "), "The file name cannot end with a period or space.");
});

test("export writes complete UTF-8 Markdown and never silently overwrites", async (context) => {
  const directory = await mkdtemp(join(tmpdir(), "simple-cheatsheets-test-"));
  context.after(() => rm(directory, { recursive: true, force: true }));

  const markdown = "# 标题\n\n保留末尾空格  \n<!-- 原样写入 -->\n";
  const target = await prepareExportTarget(directory, "notes.md");
  assert.equal(target.ok, true);
  if (!target.ok) {
    return;
  }

  await writeMarkdownExport(target, markdown);
  assert.equal(await readFile(target.path, "utf-8"), markdown);

  await assert.rejects(() => writeMarkdownExport(target, "new content"), ExportTargetExistsError);
  assert.equal(await readFile(target.path, "utf-8"), markdown);

  await overwriteMarkdownExport(target, "replacement");
  assert.equal(await readFile(target.path, "utf-8"), "replacement");
});

test("export rejects invalid filenames before touching the filesystem", async () => {
  const result = await prepareExportTarget("/does/not/need/to/exist", "CON.md");
  assert.deepEqual(result, {
    ok: false,
    error: "“CON” is a reserved file name on Windows. Choose another name.",
  });
});