// What the widgets show: which notes, each note as a line of a list or as a card, the first
// lines of a note, and the link that opens a note in View Notes.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { noteDeeplink, noteIdFrom } from "../src/lib/links";
import type { Note, Tag } from "../src/lib/types";
import { firstLines, SHOWS, WIDGET_NOTES, widgetCard, widgetNotes } from "../src/lib/widget";

const note = (title: string, extra: Partial<Note> = {}): Note => ({
  id: `id-${title}`,
  title,
  body: "",
  tags: [],
  is_draft: false,
  createdAt: "2026-05-07T17:00:00.000Z",
  updatedAt: "2026-05-08T01:02:03.000Z",
  ...extra,
});

// Notes updated on consecutive days, the last one most recently
const dated = (titles: string[], extra: (index: number) => Partial<Note> = () => ({})): Note[] =>
  titles.map((title, index) =>
    note(title, { updatedAt: `2026-06-${String(index + 1).padStart(2, "0")}T12:00:00.000Z`, ...extra(index) }),
  );

const titles = (notes: Note[]): string[] => notes.map((item) => item.title);

describe("which notes a widget shows", () => {
  const all = dated(["Oldest", "Pinned old", "Middle", "Pinned new", "Draft", "Newest"], (index) => ({
    pinned: index === 1 || index === 3 ? true : undefined,
    is_draft: index === 4,
  }));

  test("pinned notes first, then the others, each the most recently updated first", () => {
    assert.deepEqual(titles(widgetNotes(all, "pinned-then-recent")), [
      "Pinned new",
      "Pinned old",
      "Newest",
      "Draft",
      "Middle",
      "Oldest",
    ]);
  });

  test("pinned notes only, or the most recent ones whether pinned or not", () => {
    assert.deepEqual(titles(widgetNotes(all, "pinned")), ["Pinned new", "Pinned old"]);
    assert.deepEqual(titles(widgetNotes(all, "recent")), [
      "Newest",
      "Draft",
      "Pinned new",
      "Middle",
      "Pinned old",
      "Oldest",
    ]);
  });

  test("no more than Raycast shows, and the given notes are left as they were", () => {
    const many = dated(Array.from({ length: 30 }, (_, index) => `Note ${index + 1}`));
    const before = titles(many);
    assert.equal(WIDGET_NOTES, 12);
    assert.deepEqual(titles(widgetNotes(many, "recent")).slice(0, 3), ["Note 30", "Note 29", "Note 28"]);
    assert.equal(widgetNotes(many, "recent").length, 12);
    assert.equal(widgetNotes(many, "pinned").length, 0);
    assert.deepEqual(titles(many), before);
  });
});

describe("what a widget shows of each note", () => {
  const tags: Tag[] = [
    { name: "home", color: "green" },
    { name: "work", color: "blue" },
  ];
  const groceries = note("Groceries", {
    body: "# Groceries\n\n- Milk\n- [ ] Eggs",
    tags: ["home"],
    icon: "Cart",
    pinned: true,
    updatedAt: "2026-06-03T12:00:00.000Z",
  });
  const standup = note("Standup", {
    body: "Talked about the **release**",
    tags: ["imported", "work", "home"],
    updatedAt: "2026-06-02T12:00:00.000Z",
  });
  const ideas = note("Ideas", { is_draft: true, updatedAt: "2026-06-01T12:00:00.000Z" });
  const store = { status: "ok" as const, notes: [ideas, standup, groceries], tags };
  const lines = (layout: "list" | "cards", notes = store.notes) =>
    widgetCard({ ...store, notes }, { layout }).items.map(({ title, subtitle }) => ({ title, subtitle }));

  test("in the list, a note is one line: its title", () => {
    assert.deepEqual(lines("list"), [
      { title: "Groceries", subtitle: undefined },
      { title: "Standup", subtitle: undefined },
      { title: "Ideas", subtitle: undefined },
    ]);
  });

  test("on a card, the first lines stand out below the note's title; without text the title does", () => {
    assert.deepEqual(lines("cards"), [
      { title: "Milk · ☐ Eggs", subtitle: "Groceries" },
      { title: "Talked about the release", subtitle: "Standup" },
      { title: "Ideas", subtitle: undefined },
    ]);
  });

  test("a note without a title still has a line to show", () => {
    const untitled = [note("  ", { body: "Some text" })];
    assert.deepEqual(lines("list", untitled), [{ title: "Untitled note", subtitle: undefined }]);
    assert.deepEqual(lines("cards", untitled), [{ title: "Some text", subtitle: "Untitled note" }]);
  });

  test("a note has its own icon, in the color of its first tag that is in the tag list", () => {
    assert.deepEqual(
      widgetCard(store, { layout: "list" }).items.map(({ id, icon, color }) => ({ id, icon, color })),
      [
        { id: "id-Groceries", icon: "Cart", color: "green" },
        // "imported" is on the note but not in the tag list, so the next tag counts
        { id: "id-Standup", icon: "Document", color: "blue" },
        { id: "id-Ideas", icon: "Document", color: undefined },
      ],
    );
  });

  test("a pinned note and a draft are marked, but not as pinned where every note is", () => {
    const marks = (show?: string) => widgetCard(store, { layout: "list", show }).items.map((item) => item.marker);
    assert.deepEqual(marks(), ["pinned", undefined, "draft"]);
    assert.deepEqual(marks("pinned"), [undefined]);
  });

  test("a setting that is missing or unknown counts as the first choice", () => {
    const first = widgetCard(store, { layout: "list", show: SHOWS[0] });
    for (const show of [undefined, "", "everything", 3]) {
      assert.deepEqual(widgetCard(store, { layout: "list", show }), first);
    }
  });

  test("without notes to show, the widget says what to do, and Enter does it", () => {
    const none = widgetCard({ status: "ok", notes: [], tags }, { layout: "list" });
    assert.deepEqual(none.empty, { title: "No notes yet", subtitle: "Create your first note" });
    assert.deepEqual(none.actions, ["create", "view"]);

    const nonePinned = widgetCard({ ...store, notes: [standup, ideas] }, { layout: "cards", show: "pinned" });
    assert.deepEqual(nonePinned.items, []);
    assert.deepEqual(nonePinned.empty, { title: "No pinned notes", subtitle: "Pin one in View Notes" });
    assert.deepEqual(nonePinned.actions, ["view", "create"]);
  });

  test("while the notes file cannot be read, a widget shows no notes and only leads to View Notes", () => {
    const card = widgetCard({ status: "unreadable", notes: [], tags }, { layout: "list" });
    assert.deepEqual(card.items, []);
    assert.deepEqual(card.empty, { title: "Notes can't be read", subtitle: "Open View Notes to fix it" });
    assert.deepEqual(card.actions, ["view"]);
  });
});

describe("the first lines of a note", () => {
  test("lines become one line of text, set apart with a dot unless they end in punctuation", () => {
    assert.equal(firstLines("Milk\n\nEggs\r\nBread"), "Milk · Eggs · Bread");
    assert.equal(firstLines("Decisions:\nShip v2\nHire a PM."), "Decisions: Ship v2 · Hire a PM.");
    assert.equal(firstLines("  \n\n---\n"), "");
  });

  test("Markdown syntax is left out, and the text reads as it does once rendered", () => {
    assert.equal(
      firstLines("## Plan for *today*\n\nSome **bold** and a [link](https://example.com) with `code`"),
      "Plan for today · Some bold and a link with code",
    );
    assert.equal(firstLines("> Quoted\n\n<div>Shown</div>\n\nTom &amp; Jerry"), "Quoted · Shown · Tom & Jerry");
    assert.equal(firstLines("| Name | Qty |\n| --- | --- |\n| Milk | 2 |"), "Name | Qty · Milk | 2");
  });

  test("a bullet says nothing, a number says which step, a checkbox says whether it is done", () => {
    assert.equal(firstLines("- Milk\n- Eggs"), "Milk · Eggs");
    assert.equal(firstLines("1. Preheat\n2. Bake"), "1. Preheat · 2. Bake");
    assert.equal(firstLines("- [ ] Call the bank\n- [x] Pay rent"), "☐ Call the bank · ☑ Pay rent");
  });

  test("a first line that only repeats the title is left out", () => {
    assert.equal(firstLines("# Groceries\n\n- Milk", "Groceries"), "Milk");
    assert.equal(firstLines("# Groceries for the week\nMilk", "Groceries"), "Groceries for the week · Milk");
  });

  test("long text is cut at a word, never through an emoji, and a long note is read from its start only", () => {
    const text = "The quick brown fox jumps over the lazy dog and keeps running through the forest";
    assert.equal(firstLines(text, "", 40), "The quick brown fox jumps over the lazy…");
    assert.equal(firstLines("😀".repeat(30), "", 11), `${"😀".repeat(5)}…`);
    const long = `First line\nSecond line\n${"filler text that goes on and on\n".repeat(50_000)}`;
    assert.equal(firstLines(long, "", 30), "First line · Second line…");
  });
});

describe("the widgets in the manifest", () => {
  const root = process.cwd();
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const widgets: { name: string; preferences?: { name: string; default?: string; data?: { value: string }[] }[] }[] =
    manifest.widgets;
  const source = fs.readFileSync(path.join(root, "src", "components", "notesWidget.tsx"), "utf8");

  test("every widget has its file, and every file in src/widgets is a widget", () => {
    assert.deepEqual(
      fs.readdirSync(path.join(root, "src", "widgets")).sort(),
      widgets.map((widget) => `${widget.name}.tsx`).sort(),
    );
  });

  test("the choices of Notes to Show are the ones the code knows, the first being the default", () => {
    for (const widget of widgets) {
      assert.deepEqual(
        widget.preferences?.map((preference) => preference.name),
        ["show"],
        widget.name,
      );
      const [show] = widget.preferences ?? [];
      assert.deepEqual(
        show.data?.map((choice) => choice.value),
        [...SHOWS],
        widget.name,
      );
      assert.equal(show.default, SHOWS[0], widget.name);
    }
  });

  test("the commands a widget opens are commands of the extension", () => {
    const commands = new Set(manifest.commands.map((command: { name: string }) => command.name));
    const launched = [...source.matchAll(/launchCommand\(\{\s*name:\s*"([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual([...new Set(launched)].sort(), ["create", "index"]);
    assert.ok(launched.every((name) => commands.has(name)));
  });

  test("a widget only reads: nothing in it saves, deletes or shows a message on its own", () => {
    for (const forbidden of ["change(", "syncNow", "catchUp", "showToast", "showHUD", "confirmAlert", "Action.Push"]) {
      assert.ok(!source.includes(forbidden), forbidden);
    }
  });
});

describe("opening a note from a widget or a quicklink", () => {
  const VIEW_NOTES = "raycast://extensions/biknandy/quick-notes/index";

  test("the note's id reaches View Notes as it is, whatever characters it has", () => {
    assert.equal(noteDeeplink(VIEW_NOTES, "id-1"), `${VIEW_NOTES}?context=%7B%22noteId%22%3A%22id-1%22%7D`);
    for (const id of ["id-1", "legacy-0a1b2c3d4e5f6a7b8c9d-2", "2026-05-07T17:00:00.000Z a+b&c=d/é#?", "😀"]) {
      const raw = noteDeeplink(VIEW_NOTES, id).split("?context=")[1];
      assert.doesNotMatch(raw, /[ +&#?]/, "nothing in it can be taken for another part of the link");
      assert.equal(noteIdFrom(JSON.parse(decodeURIComponent(raw))), id);
      // What a widget hands over when a note on it is clicked
      assert.equal(noteIdFrom({ noteId: id }), id);
    }
  });

  test("anything else View Notes is launched with selects nothing", () => {
    for (const context of [undefined, null, "id-1", 7, [], {}, { noteId: "" }, { noteId: 7 }, { note: "id-1" }]) {
      assert.equal(noteIdFrom(context), undefined);
    }
  });
});
