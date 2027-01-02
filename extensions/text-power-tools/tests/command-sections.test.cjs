const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { ALL_COMMANDS, COMMAND_SECTIONS } = require("../src/lib/commands.ts");
const {
  normalizeCommandSections,
  resolveSelectedItemId,
  findCommandIdForItemId,
} = require("../src/lib/commandSections.ts");
const { sortLinesCommand } = require("../src/lib/registry/sort/sortLines.ts");
const { trimLinesCommand } = require("../src/lib/registry/sanitize/trimLines.ts");
const { convertColorCommand } = require("../src/lib/registry/convert/convertColor.ts");

describe("CommandBrowser grouped sections", () => {
  it("keeps flat command arrays working and groups them by category in first-seen order", () => {
    const sections = normalizeCommandSections([sortLinesCommand, trimLinesCommand, convertColorCommand]);
    assert.deepEqual(
      sections.map((section) => [section.title, section.commands.map((cmd) => cmd.id)]),
      [
        ["Sort", [sortLinesCommand.id]],
        ["Trim, Tidy & Sanitize", [trimLinesCommand.id]],
        ["Convert", [convertColorCommand.id]],
      ],
    );
    assert.ok(sections.every((section) => section.itemPrefix === ""));
  });

  it("accepts commands grouped by section array with title, subtitle, key, and inset", () => {
    const sections = normalizeCommandSections([
      {
        key: "sorting",
        title: "Sorting",
        subtitle: "Reorder lines",
        inset: "sm",
        commands: [sortLinesCommand],
      },
      {
        title: "Cleaning",
        commands: [trimLinesCommand, convertColorCommand],
      },
      {
        title: "Empty Section",
        commands: [],
      },
    ]);

    assert.equal(sections.length, 2);
    assert.equal(sections[0].key, "sorting");
    assert.equal(sections[0].itemPrefix, "sorting:");
    assert.equal(sections[0].title, "Sorting");
    assert.equal(sections[0].subtitle, "Reorder lines");
    assert.equal(sections[0].inset, "sm");
    assert.deepEqual(
      sections[0].commands.map((cmd) => cmd.id),
      [sortLinesCommand.id],
    );
    assert.equal(sections[1].title, "Cleaning");
    assert.equal(sections[1].subtitle, "2");
    assert.deepEqual(
      sections[1].commands.map((cmd) => cmd.id),
      [trimLinesCommand.id, convertColorCommand.id],
    );
  });

  it("accepts a record keyed by section title and falls back to the category label when title is omitted", () => {
    const fromRecord = normalizeCommandSections({
      "My Sorting": [sortLinesCommand],
      Colors: [convertColorCommand],
    });
    assert.deepEqual(
      fromRecord.map((section) => [section.key, section.title, section.commands.map((cmd) => cmd.id)]),
      [
        ["section:0", "My Sorting", [sortLinesCommand.id]],
        ["section:1", "Colors", [convertColorCommand.id]],
      ],
    );

    const fallback = normalizeCommandSections([{ commands: [trimLinesCommand] }]);
    assert.equal(fallback[0].title, "Trim, Tidy & Sanitize");
    assert.equal(fallback[0].itemPrefix, "section:0:");
  });

  it("disambiguates duplicate section keys and keeps stable prefixes", () => {
    const sections = normalizeCommandSections([
      { key: "dup", title: "One", commands: [sortLinesCommand] },
      { key: "dup", title: "Two", commands: [trimLinesCommand] },
    ]);
    assert.notEqual(sections[0].key, sections[1].key);
    assert.notEqual(sections[0].itemPrefix, sections[1].itemPrefix);
  });

  it("keeps the selected item instance when the same command appears in multiple sections", () => {
    const duplicate = sortLinesCommand;
    const sections = [
      { itemPrefix: "fav:", items: [duplicate] },
      { itemPrefix: "suggest:", items: [duplicate] },
      { itemPrefix: "recent:", items: [duplicate] },
    ];

    assert.equal(resolveSelectedItemId(sections, "suggest:" + duplicate.id), "suggest:" + duplicate.id);
    assert.equal(resolveSelectedItemId(sections, "recent:" + duplicate.id), "recent:" + duplicate.id);
    assert.equal(findCommandIdForItemId(sections, "recent:" + duplicate.id), duplicate.id);
    assert.equal(resolveSelectedItemId(sections, "missing:" + duplicate.id), undefined);
  });

  it("exports every command exactly once across COMMAND_SECTIONS", () => {
    const ids = COMMAND_SECTIONS.flatMap((section) => section.commands.map((cmd) => cmd.id));
    assert.equal(ids.length, ALL_COMMANDS.length);
    assert.deepEqual(new Set(ids), new Set(ALL_COMMANDS.map((cmd) => cmd.id)));
    assert.ok(COMMAND_SECTIONS.every((section) => section.title && section.commands.length > 0));
  });
});
