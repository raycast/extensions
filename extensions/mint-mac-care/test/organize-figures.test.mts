// Organize a Folder (Yukun, 2026-12-30: "让用户直接 organize 某一个 folder，按照预置的 template"): the picture says how many files
// go into how many folders, its dots add up, and a new template's folders are never the old one's.
import assert from "node:assert/strict";
import test from "node:test";
import { FOLDERS_DRAWN, filesPerDot, organizePicture } from "../src/organize-figures.ts";
import * as model from "../src/mint-model.ts";
import { js, render } from "./free-disk-view.mts";
import { evaluate, viewSource } from "./source-expression.mts";

const FOLDER = { path: "/Users/y/Downloads", organizeTemplate: "media" as const };
const COUNTS = { Images: 312, Documents: 208, Archives: 141, Installers: 96, Videos: 64, Other: 40 };
const RESULT = { filesMoved: 861, categoryCounts: COUNTS };
const svgOf = (markdown: string) => Buffer.from(/base64,([^?]+)/.exec(markdown)![1], "base64").toString("utf8");
const said = (markdown: string) =>
  [...svgOf(markdown).matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((match) => match[1]);
const rows = (markdown: string) =>
  [...svgOf(markdown).matchAll(/ d="([^"]*)"/g)].map((match) => (match[1].match(/h1/g) ?? []).length);

test("the picture: files into folders, each folder's dots its files, and the three ways to sort", () => {
  const picture = organizePicture(FOLDER, "Off", RESULT, 861, "dark");
  const words = said(picture);
  for (const line of ["861", "files into 6 folders", "Nothing moves until you press ↵.", "Each dot is 5 files"])
    assert.ok(words.includes(line), `${line}: ${words.join(" | ")}`);
  for (const line of [...Object.keys(COUNTS), "By type", "By date", "By source", "⌘T"])
    assert.ok(words.includes(line), line);
  assert.ok(!words.includes("By topic"), "offered only where the folder already has it");
  Object.values(COUNTS).forEach((count, index) => assert.ok(Math.abs(rows(picture)[index] * 5 - count) <= 2.5));
  assert.match(picture, /^!\[861 files to sort\]/);
  assert.ok(picture.length < 45_000);
});

test("many folders are drawn to a bound and the rest counted; a dot stands for a round number of files", () => {
  const counts = Object.fromEntries(Array.from({ length: 14 }, (_, index) => [`2026-${index}`, 26_000 - index * 1000]));
  const words = said(organizePicture(FOLDER, "Off", { filesMoved: 273_000, categoryCounts: counts }, 273_000, "light"));
  assert.ok(words.includes("273,000") && words.includes("files into 14 folders"));
  assert.ok(words.includes(`${14 - FOLDERS_DRAWN} more folders`));
  assert.deepEqual([1, 82, 83, 312, 2600].map(filesPerDot), [1, 1, 2, 5, 50]);
});

test("through a run each folder lights as its files land, and what is left goes down; then the receipt", () => {
  const running = said(
    organizePicture(FOLDER, "Off", RESULT, 861, "dark", {
      struck: new Set(["Images", "Videos"]),
      running: "Organizing · 2 of 6 folders",
    }),
  );
  assert.ok(running.includes("485") && running.includes("Organizing · 2 of 6 folders"));
  const done = said(
    organizePicture(FOLDER, "Off", { filesMoved: 0, categoryCounts: {} }, 0, "dark", {
      receipt: { bytes: 0, text: "861 files sorted into 6 folders" },
    }),
  );
  assert.ok(done.includes("Tidy") && done.includes("861 files sorted into 6 folders"));
});

test("the line under it is Auto Care's own state, and says nothing while that is not read", () => {
  const line = (care: string, toSort: number | undefined) =>
    said(organizePicture(FOLDER, care, toSort ? RESULT : undefined, toSort, "dark"));
  assert.ok(line("Daily at 9:00 AM", 861).includes("Organized daily at 9:00 AM."));
  assert.ok(line("As files arrive", 861).includes("Organized as files arrive."));
  assert.ok(line("Locked", 861).includes("Nothing moves until you press ↵."));
  assert.ok(!line("…", 861).some((words) => /moves|Organized/.test(words)));
  assert.ok(line("Off", 0).includes("Every loose file is in its folder."));
  assert.ok(line("Off", undefined).includes("Looking at where its files go."));
});

test("after a new template, neither the count nor the folders are the old one's until Mint answers", () => {
  const view = viewSource("mint-organize.tsx");
  const row = view.indexOf("function FolderRow(");
  const setTemplate = view.slice(view.indexOf("async function setTemplate(", row));
  const spent = /setSpent\((.+)\);/.exec(setTemplate.slice(0, setTemplate.indexOf("catch")))![1];
  for (const previous of [RESULT, undefined]) {
    const preview = { data: previous && { result: previous }, isLoading: true };
    const values = render(view, row, ["counted", "result", "toSort", "busy"], {
      ...model,
      saved: 14,
      plan: undefined,
      spent: evaluate(js(`(${spent})`), { preview }),
      preview,
      run: undefined,
      strike: { active: false },
    });
    assert.deepEqual([values.result, values.toSort], [undefined, undefined]);
  }
  // ↵ says how many files it moves.
  assert.match(view, /title=\{`Organize \$\{plural\(ready\.filesMoved, "File"\)\}`\}/);
});

test("the walk of 12-31: after a run the pane leads with what was sorted while Mint looks again, then Tidy", () => {
  const folder = { path: "/Users/person/Desktop", organizeTemplate: "source" } as never;
  const words = (toSort: number | undefined, text: string) =>
    [
      ...Buffer.from(
        /base64,([^?]+)/.exec(
          organizePicture(folder, "Off", undefined, toSort, "dark", { receipt: { bytes: 0, text } }),
        )![1],
        "base64",
      )
        .toString("utf8")
        .matchAll(/<text[^>]*>([^<]*)<\/text>/g),
    ].map((match) => match[1]);
  const text = "1,313 files sorted into 2 folders";
  const waiting = words(undefined, text);
  for (const line of ["1,313", "files sorted into 2 folders", "Checking what is left."])
    assert.ok(waiting.includes(line), `${line}: ${waiting.join(" | ")}`);
  assert.ok(!waiting.includes("…"));
  const tidy = words(0, text);
  for (const line of ["Tidy", text]) assert.ok(tidy.includes(line), `${line}: ${tidy.join(" | ")}`);
});
