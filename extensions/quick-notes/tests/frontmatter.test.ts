import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { parseMarkdownNote, renderNoteFile, serializeNoteToMarkdown } from "../src/lib/frontmatter";
import type { MarkdownNoteInput } from "../src/lib/frontmatter";
import { notes, parseInputs } from "./fixtures/legacy-input";
import { golden } from "./helpers/golden";

// Dates survive a JSON round trip as ISO strings, which is how the golden file stores them
const asStored = <T>(value: T): T => JSON.parse(JSON.stringify(value));

const note = (extra: Partial<MarkdownNoteInput> = {}): MarkdownNoteInput => ({
  title: "Title",
  body: "body",
  tags: [],
  createdAt: "2026-05-07T17:00:00.000Z",
  ...extra,
});

describe("writing a note as markdown", () => {
  test("every note is written byte for byte as the published version writes it", () => {
    assert.deepEqual(
      notes.map((n) => [n.title, serializeNoteToMarkdown(n)]),
      golden.serialized,
    );
  });
});

describe("reading a markdown file", () => {
  // Where this version reads a file differently from the published one, on purpose
  const changed: Record<string, Record<string, unknown>> = {
    // A byte order mark in front no longer hides the frontmatter
    "byte order mark": { body: "x", hasFrontmatter: true, title: "T" },
    // A quoted tag that contains a comma is no longer split in two when it is not the first
    "mixed quoting in tags": {
      body: "x",
      hasFrontmatter: true,
      tags: ["plain", "with, comma", "single", "spaced out"],
    },
  };

  for (const { name, input } of parseInputs) {
    test(name, () => {
      const published = golden.parsed.find((entry) => entry.name === name);
      assert.ok(published, "missing from the golden file");
      assert.deepEqual(asStored(parseMarkdownNote(input)), changed[name] ?? published.result);
    });
  }

  test("every deliberate difference is still a difference", () => {
    for (const name of Object.keys(changed)) {
      const published = golden.parsed.find((entry) => entry.name === name);
      assert.notDeepEqual(changed[name], published?.result);
    }
  });

  test("tags written by Quick Notes read back the same, whatever they contain", () => {
    const tags = ["plain", "a, b", 'c"d', "e\\f", "  spaced  ", "x,y,z", "'single'", "[brackets]", "日本"];
    const parsed = parseMarkdownNote(serializeNoteToMarkdown(note({ tags })));
    assert.deepEqual(parsed.tags, tags);
  });

  test("a note written and read back keeps its title and tags", () => {
    for (const n of notes) {
      const parsed = parseMarkdownNote(serializeNoteToMarkdown(n));
      assert.equal(parsed.title, n.title);
      assert.deepEqual(parsed.tags ?? [], n.tags);
      assert.equal(parsed.icon, n.icon);
    }
  });
});

describe("rewriting a file that already exists", () => {
  test("a file written by Quick Notes is rewritten exactly as before", () => {
    for (const n of notes) {
      const written = serializeNoteToMarkdown(n);
      assert.equal(renderNoteFile(n, written), written);
    }
  });

  test("a changed note gives the same bytes as writing it from scratch", () => {
    for (const n of notes) {
      const edited = { ...n, title: `${n.title} 2`, body: `${n.body}\nmore`, tags: [...n.tags, "new"], icon: "Star" };
      assert.equal(renderNoteFile(edited, serializeNoteToMarkdown(n)), serializeNoteToMarkdown(edited));
    }
  });

  test("a file without frontmatter gets the standard one", () => {
    assert.equal(renderNoteFile(note(), "just text\n"), serializeNoteToMarkdown(note()));
    assert.equal(renderNoteFile(note(), undefined), serializeNoteToMarkdown(note()));
    assert.equal(renderNoteFile(note(), ""), serializeNoteToMarkdown(note()));
  });

  test("frontmatter keys Quick Notes does not manage are kept", () => {
    const existing = [
      "---",
      "layout: post",
      "# a comment",
      'title: "Title"',
      "aliases:",
      "  - first",
      "  - second",
      "date: 2026-05-07 10:00:00",
      "nested:",
      "  key: value",
      "",
      "  other: thing",
      'tags: ["old"]',
      "custom_flag: true",
      "---",
      "",
      "# Title",
      "",
      "old body",
      "",
    ].join("\n");
    assert.equal(
      renderNoteFile(note({ body: "new body", tags: ["new"], icon: "Star" }), existing),
      [
        "---",
        "layout: post",
        "# a comment",
        'title: "Title"',
        "aliases:",
        "  - first",
        "  - second",
        "date: 2026-05-07 10:00:00",
        'icon: "Star"',
        "nested:",
        "  key: value",
        "",
        "  other: thing",
        'tags: ["new"]',
        "custom_flag: true",
        "---",
        "",
        "# Title",
        "",
        "new body",
        "",
      ].join("\n"),
    );
  });

  test("the order of the frontmatter is the file's own", () => {
    const existing = ["---", "tags: [b, a]", "layout: post", "title: Title", "---", "", "text"].join("\n");
    // Nothing the note says differs, so only the missing date is added, after the title
    assert.equal(
      renderNoteFile(note({ tags: ["b", "a"], body: "text" }), existing),
      [
        "---",
        "tags: [b, a]",
        "layout: post",
        "title: Title",
        "date: 2026-05-07 10:00:00",
        "---",
        "",
        "# Title",
        "",
        "text",
        "",
      ].join("\n"),
    );
    // A file with frontmatter of its own and none of ours gets ours on top
    assert.equal(
      renderNoteFile(note({ tags: ["x"], icon: "Star" }), "---\nlayout: post\n---\ntext"),
      [
        "---",
        'title: "Title"',
        "date: 2026-05-07 10:00:00",
        'icon: "Star"',
        'tags: ["x"]',
        "layout: post",
        "---",
        "",
        "# Title",
        "",
        "body",
        "",
      ].join("\n"),
    );
  });

  test("writing the result again changes nothing", () => {
    const files = [
      "---\ntags: [b, a]\nlayout: post\ntitle: Title\n---\n\ntext",
      "---\nlayout: post\n---\ntext",
      "---\ntitle: one\nother: 1\ntitle: two\n\n# comment\ntags:\n  - a\n\n  - b\nicon: x\n---\n",
      "---\ndate: nonsense\nicon:\n  nested: 1\n- stray\n---\nbody",
      "no frontmatter",
      "",
    ];
    const versions = [
      note(),
      note({ tags: ["a", "b"], icon: "Star" }),
      note({ title: 'Quote " and \\ slash', body: "# Quote\n\ntext\n" }),
    ];
    for (const existing of files) {
      for (const version of versions) {
        const once = renderNoteFile(version, existing);
        assert.equal(renderNoteFile(version, once), once);
        // ...and it reads back as the note
        const parsed = parseMarkdownNote(once);
        assert.equal(parsed.title, version.title);
        assert.deepEqual(parsed.tags ?? [], version.tags);
        assert.equal(parsed.icon, version.icon);
      }
    }
  });

  test("lines that already say the right thing are left as the user wrote them", () => {
    const existing = ["---", "title: Title", "date: 2026-05-07", "tags:", "  - one", "  - two", "---", "old"].join(
      "\n",
    );
    const rendered = renderNoteFile(
      note({ tags: ["one", "two"], createdAt: "2026-05-07T00:00:00.000Z", body: "new" }),
      existing,
    );
    assert.equal(
      rendered,
      [
        "---",
        "title: Title",
        "date: 2026-05-07",
        "tags:",
        "  - one",
        "  - two",
        "---",
        "",
        "# Title",
        "",
        "new",
        "",
      ].join("\n"),
    );
  });

  test("a managed line is replaced when the note says something else", () => {
    const existing = ["---", "title: Old", "date: 2020-01-01", "icon: Star", "tags:", "  - one", "---", "x"].join("\n");
    assert.equal(
      renderNoteFile(note({ tags: ["two"] }), existing),
      [
        "---",
        'title: "Title"',
        "date: 2026-05-07 10:00:00",
        'tags: ["two"]',
        "---",
        "",
        "# Title",
        "",
        "body",
        "",
      ].join("\n"),
    );
  });

  test("tags and icon are removed from the file when the note has none", () => {
    const existing = ["---", 'title: "Title"', 'icon: "Star"', 'tags: ["a"]', "keep: me", "---", "x"].join("\n");
    assert.equal(
      renderNoteFile(note(), existing),
      ["---", 'title: "Title"', "date: 2026-05-07 10:00:00", "keep: me", "---", "", "# Title", "", "body", ""].join(
        "\n",
      ),
    );
  });

  test("an empty tag list in the file is kept when the note has no tags", () => {
    const existing = ["---", 'title: "Title"', "date: 2026-05-07 10:00:00", "tags: []", "---", "x"].join("\n");
    assert.equal(
      renderNoteFile(note(), existing),
      ["---", 'title: "Title"', "date: 2026-05-07 10:00:00", "tags: []", "---", "", "# Title", "", "body", ""].join(
        "\n",
      ),
    );
  });

  test("a repeated managed key is written once", () => {
    const existing = ["---", "title: one", "other: 1", "title: two", "---", "x"].join("\n");
    assert.equal(
      renderNoteFile(note(), existing),
      ["---", 'title: "Title"', "date: 2026-05-07 10:00:00", "other: 1", "---", "", "# Title", "", "body", ""].join(
        "\n",
      ),
    );
  });

  test("windows line endings and a byte order mark in the old file do not leak into the new one", () => {
    const existing = `${String.fromCharCode(0xfeff)}---\r\ntitle: "Title"\r\nextra: 1\r\n---\r\n\r\nold\r\n`;
    assert.equal(
      renderNoteFile(note(), existing),
      ["---", 'title: "Title"', "date: 2026-05-07 10:00:00", "extra: 1", "---", "", "# Title", "", "body", ""].join(
        "\n",
      ),
    );
  });

  test("what is rewritten reads back as the note", () => {
    const existing = ["---", "layout: post", "tags:", "- a", "summary: |", "  line", "---", "x"].join("\n");
    const n = note({ tags: ["b", "c"], body: "the body", icon: "Star" });
    const parsed = parseMarkdownNote(renderNoteFile(n, existing));
    assert.equal(parsed.title, n.title);
    assert.deepEqual(parsed.tags, n.tags);
    assert.equal(parsed.icon, n.icon);
    assert.equal(parsed.body, n.body);
  });
});
