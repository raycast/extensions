// Inputs for the behavior recorded from the published version of Quick Notes.
// What that version produced for them is in legacy-golden.json; see tests/README.md.

/** A note exactly as the published version stores it in quick-notes.json. */
export interface LegacyNote {
  title: string;
  icon?: string;
  body: string;
  tags: string[];
  is_draft: boolean;
  summary?: string;
  createdAt: string;
  updatedAt: string;
}

const note = (title: string, body: string, extra: Partial<LegacyNote> = {}): LegacyNote => ({
  title,
  body,
  tags: [],
  is_draft: false,
  createdAt: "2026-05-07T17:00:00.000Z",
  updatedAt: "2026-05-08T01:02:03.000Z",
  ...extra,
});

/** A store with one note for every shape the Markdown writer has to handle. */
export const notes: LegacyNote[] = [
  note("Shopping List", "- milk\n- eggs", { icon: "Document", tags: ["home"] }),
  note('Meeting Notes: Q3 "Plan"', '# Meeting Notes: Q3 "Plan"\n\nAgenda', {
    icon: "Calendar",
    tags: ["work", "q3"],
    createdAt: "2026-01-15T08:30:45.123Z",
  }),
  note("No Tags", "Just text"),
  note("Draft idea", "", { is_draft: true, icon: "Document" }),
  note("Trailing newline", "line one\nline two\n", { tags: ["a, b", 'c"d', "e\\f", "  spaced  "] }),
  note("Leading blank", "\n\n  \nstarts after blanks"),
  note("Windows body", "first\r\nsecond\r\n", { icon: "Document" }),
  note("Back\\slash", "x"),
  note("日本語のメモ", "本文", { tags: ["日本"] }),
  note("Émojis 🎉 & Ünïcode", "ok", { icon: "Star" }),
  note("Summary note", "long text", { summary: "short", icon: "Document" }),
  note("Heading inside", "Intro\n\n# Heading inside\n\nMore", { tags: ["x"] }),
  note("Own heading with spaces", "# Own heading with spaces   \nbody"),
  note("Midnight", "new year", { createdAt: "2027-01-01T07:59:59.999Z" }),
];

/** Titles whose file name the published version derives with slugify. */
export const titles: string[] = [
  ...notes.map((n) => n.title),
  "C++ tips",
  "What?",
  "What",
  "100%",
  "a/b",
  "a\\b",
  "Q&A",
  "  padded  ",
  "under_score",
  "dots.in.title",
  "Trailing dot.",
  "UPPER lower",
  "tab\tsep",
  "multi   space",
  "über",
  "naïve café",
  "$5 (five)",
  "it's",
  "semi;colon",
  "<tag>",
  "pipe|pipe",
  "star*star",
  "CON",
  "",
  "🎉",
  "note #1",
  "50% off!",
  "@home",
  "~tilde",
  "a+b=c",
  "new\nline",
  "Ideas",
  "ideas",
  "中文",
  "한국어",
  "עברית",
  "ไทย",
  "Привет мир",
  "Ελληνικά",
  "a-b",
  "a - b",
  "-leading dash",
  "x".repeat(100),
];

/** Markdown the published parser is run on. */
export const parseInputs: { name: string; input: string }[] = [
  { name: "plain text", input: "just a line\nand another" },
  {
    name: "full frontmatter with generated heading",
    input:
      '---\ntitle: "Your Blog Post Title"\ndate: 2026-05-07 10:00:00\nicon: "Document"\ntags: ["example", "jekyll"]\n---\n\n# Your Blog Post Title\n\nYour note body...\n',
  },
  {
    name: "block list tags",
    input: "---\ntitle: Obsidian note\ntags:\n  - one\n  - \"two words\"\n  - 'it''s'\n---\nbody\n",
  },
  {
    name: "single quoted values",
    input: "---\ntitle: 'It''s here'\nicon: 'Star'\ntags: ['a', 'b''c']\n---\n\ntext",
  },
  {
    name: "unknown keys and nested values",
    input:
      "---\nlayout: post\ntitle: Plain title\naliases:\n  - first\n  - second\nnested:\n  key: value\ndate: 2026-05-07\ncustom_flag: true\n---\n\n# Plain title\n\nBody",
  },
  {
    name: "crlf everywhere",
    input: '---\r\ntitle: "Windows"\r\ntags: ["w"]\r\n---\r\n\r\n# Windows\r\n\r\nline 1\r\nline 2\r\n',
  },
  { name: "closing fence at end of file", input: '---\ntitle: "Only frontmatter"\n---' },
  { name: "heading differs from title", input: '---\ntitle: "A"\n---\n\n# B\n\ntext' },
  { name: "empty inline tags", input: '---\ntitle: "T"\ntags: []\n---\ntext' },
  { name: "tags key without items", input: '---\ntitle: "T"\ntags:\nicon: "Star"\n---\ntext' },
  { name: "invalid date", input: '---\ntitle: "T"\ndate: not a date\n---\ntext' },
  { name: "fences with trailing spaces", input: '---  \ntitle: "T"\n---\t\ntext' },
  { name: "unterminated frontmatter", input: "---\ntitle: nope\nno closing fence" },
  { name: "empty file", input: "" },
  { name: "whitespace only", input: "  \n\n\t\n" },
  {
    name: "escaped quotes and backslashes",
    input: '---\ntitle: "Say \\"hi\\" \\\\ bye"\n---\n\n# Say "hi" \\ bye\n\ntext',
  },
  { name: "leading blank lines and trailing whitespace", input: "\n\n   \nfirst\nsecond   \n\n\n" },
  { name: "mixed quoting in tags", input: '---\ntags: [plain, "with, comma", \'single\', "", spaced out ]\n---\nx' },
  { name: "generated heading with trailing spaces", input: '---\ntitle: "T"\n---\n\n# T   \nbody' },
  { name: "date with offset", input: '---\ntitle: "T"\ndate: 2026-05-07 10:00:00 -0700\n---\nx' },
  { name: "iso date", input: '---\ntitle: "T"\ndate: 2026-05-07T10:00:00.000Z\n---\nx' },
  { name: "byte order mark", input: '\uFEFF---\ntitle: "T"\n---\n\n# T\n\nx' },
  { name: "indented key is ignored", input: '---\n  title: "indented"\nicon: "Star"\n---\nx' },
  { name: "duplicate keys keep the last", input: '---\ntitle: "first"\ntitle: "second"\n---\nx' },
  { name: "horizontal rule in body", input: "intro\n\n---\n\nafter the rule" },
  { name: "heading only", input: '---\ntitle: "T"\n---\n\n# T' },
  { name: "heading then blank lines", input: '---\ntitle: "T"\n---\n# T\n\n\n\nbody' },
  { name: "empty title value", input: "---\ntitle:\n---\n\n# Heading\n\nbody" },
  { name: "key without space after colon", input: '---\ntitle:"tight"\ntags:[a,b]\n---\nx' },
];

const fm = (lines: string[], body: string) => `---\n${lines.join("\n")}\n---\n\n${body}`;

/** Stores and folders the published "Sync with Folder" is run on. */
export const syncScenarios: { name: string; notes: LegacyNote[]; files: Record<string, string> }[] = [
  {
    name: "external edits to existing notes",
    notes: [
      note("Alpha", "old alpha", { tags: ["keep"], icon: "Document" }),
      note("Beta Note", "old beta", { tags: ["one"], createdAt: "2026-02-02T10:00:00.000Z" }),
      note("Gamma", "old gamma", { tags: ["stays"] }),
      note("Delta", "delta has no file"),
    ],
    files: {
      "Alpha.md": fm(
        ['title: "Alpha"', "date: 2026-05-07 10:00:00", 'icon: "Star"', 'tags: ["keep", "added"]'],
        "# Alpha\n\nnew alpha\n",
      ),
      "Beta-Note.md": fm(
        ['title: "Beta Note"', "date: 2026-02-02 02:00:00"],
        "# Beta Note\n\nnew beta without tags key\n",
      ),
      "Gamma.md": "no frontmatter at all\n\nsecond paragraph\n",
      "ignored.txt": "not markdown",
      "UPPER.MD": "extension is case sensitive",
    },
  },
  {
    name: "new files in the folder",
    notes: [note("Existing", "unchanged body", { tags: ["t"] })],
    files: {
      "Existing.md": fm(
        ['title: "Existing"', "date: 2026-05-07 10:00:00", 'tags: ["t"]'],
        "# Existing\n\nunchanged body\n",
      ),
      "plain.md": "a plain file\n",
      "Spaced Name.md": "file name with a space\n",
      "with-frontmatter.md": fm(
        ['title: "Imported Title"', "date: 2026-03-04 05:06:07", 'icon: "Star"', "tags:", "  - block", "  - list"],
        "# Imported Title\n\nimported body\n",
      ),
      "heading-only.md": "# A Heading\n\ntext under it\n",
    },
  },
  {
    name: "file matched by frontmatter title",
    notes: [note("Renamed In Raycast", "raycast body", { tags: ["a"] }), note("Other", "other body")],
    files: {
      "old-name.md": fm(
        ['title: "Renamed In Raycast"', "date: 2026-05-07 10:00:00", 'tags: ["a", "b"]'],
        "# Renamed In Raycast\n\nfile body\n",
      ),
      "Other.md": fm(['title: "Other"', "date: 2026-05-07 10:00:00"], "# Other\n\nother body\n"),
    },
  },
  {
    name: "frontmatter title differs from the note that owns the file",
    notes: [note("Owner", "owner body")],
    files: {
      "Owner.md": fm(['title: "Edited Title"', "date: 2026-05-07 10:00:00"], "# Edited Title\n\nedited body\n"),
    },
  },
  {
    name: "empty folder keeps every note",
    notes: [note("One", "1"), note("Two", "2", { is_draft: true })],
    files: {},
  },
];
