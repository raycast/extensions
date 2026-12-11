import { describe, test } from "node:test";
import assert from "node:assert/strict";
import slugify from "slugify";
import {
  allocateFileNames,
  fileBaseName,
  isCaseSensitiveListing,
  labelledFileName,
  slugFileName,
} from "../src/lib/filenames";
import type { ExistingFile, NameRequest } from "../src/lib/filenames";
import { titles } from "./fixtures/legacy-input";
import { golden } from "./helpers/golden";

describe("file names", () => {
  test("slugify still gives the names the published version gives", () => {
    assert.deepEqual(
      titles.map((title) => [title, slugify(title)]),
      golden.slugs,
    );
    for (const [title, slug] of golden.slugs) {
      assert.equal(slugFileName(title), `${slug}.md`);
    }
  });

  test("on macOS every name that works today stays the same", () => {
    for (const [title, slug] of golden.slugs) {
      if (slug !== "") {
        assert.equal(fileBaseName(title, "darwin"), slug, title);
      }
    }
    // Punctuation that slugify keeps is still a name
    for (const title of ["!!!", "C++", "...", ":-)", "$$$", "(1)", "~"]) {
      assert.equal(fileBaseName(title, "darwin"), slugify(title), title);
    }
    // ...and so is a name close to the longest a folder can hold
    const long = "a".repeat(252);
    assert.equal(fileBaseName(long, "darwin"), long);
    assert.equal(fileBaseName(long, "win32"), long);
  });

  test("on Windows a name stays the same unless Windows cannot store it", () => {
    const changed: Record<string, string> = {
      'Meeting Notes: Q3 "Plan"': "Meeting-Notes-Q3-Plan",
      "star*star": "starstar",
      CON: "CON_",
    };
    for (const [title, slug] of golden.slugs) {
      if (slug !== "") {
        assert.equal(fileBaseName(title, "win32"), changed[title] ?? slug, title);
      }
    }
  });

  test("a title slugify cannot handle keeps its own characters", () => {
    for (const platform of ["darwin", "win32"] as const) {
      assert.equal(fileBaseName("日本語のメモ", platform), "日本語のメモ");
      assert.equal(fileBaseName("中文", platform), "中文");
      assert.equal(fileBaseName("한국어", platform), "한국어");
      assert.equal(fileBaseName("עברית", platform), "עברית");
      assert.equal(fileBaseName("ไทย", platform), "ไทย");
      assert.equal(fileBaseName("🎉", platform), "🎉");
      assert.equal(fileBaseName("日本語 の メモ", platform), "日本語-の-メモ");
      // slugify alone would name this one `:-""`
      assert.equal(fileBaseName('日本: "語"/メモ?', platform), "日本-語メモ");
      assert.equal(fileBaseName("日本!", platform), "日本!");
      assert.equal(fileBaseName("", platform), "note");
      assert.equal(fileBaseName("???", platform), "note");
    }
  });

  test("a title too long for a file name is shortened and stays distinct", () => {
    const long = "word ".repeat(80);
    const base = fileBaseName(long, "darwin");
    assert.equal(Buffer.byteLength(`${base}.md`), 255);
    assert.match(base, /-[0-9a-f]{8}$/);
    assert.equal(fileBaseName(long, "darwin"), base);
    assert.notEqual(fileBaseName(`${long}!`, "darwin"), base);
    const cjk = fileBaseName("語".repeat(200), "darwin");
    assert.ok(Buffer.byteLength(`${cjk}.md`) <= 255);
    assert.match(cjk, /^語+-[0-9a-f]{8}$/);
  });

  test("the name of a copy that is set aside always fits", () => {
    assert.equal(
      labelledFileName("Shopping List", "Raycast version 2026-12-07 10.00.00", "darwin"),
      "Shopping-List (Raycast version 2026-12-07 10.00.00).md",
    );
    const long = labelledFileName("a".repeat(252), "Raycast version 2026-12-07 10.00.00", "darwin");
    assert.equal(Buffer.byteLength(long), 255);
    assert.match(long, /^a+ \(Raycast version 2026-12-07 10\.00\.00\)\.md$/);
    assert.equal(
      labelledFileName('Notes: "Q3"', "Raycast version 2026-12-07 10.00.00", "win32"),
      "Notes-Q3 (Raycast version 2026-12-07 10.00.00).md",
    );
  });
});

describe("which file each note gets", () => {
  let counter = 0;
  const note = (title: string, extra: Partial<NameRequest> = {}): NameRequest => ({
    id: title,
    title,
    createdAt: new Date(Date.UTC(2026, 0, 1) + counter++ * 1000).toISOString(),
    ...extra,
  });
  const names = (
    notes: NameRequest[],
    existing: (ExistingFile | string)[] = [],
    platform: NodeJS.Platform = "darwin",
  ) =>
    Object.fromEntries(
      allocateFileNames(
        notes,
        existing.map((file) => (typeof file === "string" ? { name: file } : file)),
        platform,
      ),
    );

  test("different titles get their plain names", () => {
    assert.deepEqual(names([note("Shopping List"), note("Ideas")]), {
      "Shopping List": "Shopping-List.md",
      Ideas: "Ideas.md",
    });
  });

  test("two titles with the same slug: the older note keeps the plain name", () => {
    const older = note("What?");
    const newer = note("What");
    assert.deepEqual(names([newer, older]), { "What?": "What.md", What: "What-2.md" });
  });

  test("titles that differ only in case do not share a file", () => {
    assert.deepEqual(names([note("Ideas"), note("ideas")]), { Ideas: "Ideas.md", ideas: "ideas-2.md" });
  });

  test("a folder that tells upper and lower case apart keeps both names", () => {
    assert.equal(isCaseSensitiveListing(["Ideas.md", "ideas.md"]), true);
    assert.equal(isCaseSensitiveListing(["Ideas.md", "other.md"]), false);
    assert.deepEqual(names([note("Ideas"), note("ideas")], ["Ideas.md", "ideas.md"]), {
      Ideas: "Ideas.md",
      ideas: "ideas.md",
    });
  });

  test("the note named in the file keeps it, even if it is the newer one", () => {
    const older = note("What?");
    const newer = note("What");
    assert.deepEqual(names([older, newer], [{ name: "What.md", title: "What" }]), {
      What: "What.md",
      "What?": "What-2.md",
    });
  });

  test("a note keeps the file it was last written to", () => {
    const first = note("What?", { recordedFile: "What-2.md" });
    const second = note("What", { recordedFile: "What.md" });
    assert.deepEqual(names([first, second], ["What.md", "What-2.md"]), { "What?": "What-2.md", What: "What.md" });
    // ...also once the other note is gone
    assert.deepEqual(names([first], ["What-2.md"]), { "What?": "What-2.md" });
  });

  test("a renamed note moves to the name of its new title", () => {
    assert.deepEqual(names([note("New Title", { recordedFile: "Old-Title.md" })], ["Old-Title.md"]), {
      "New Title": "New-Title.md",
    });
  });

  test("a renamed note does not take a file that belongs to something else", () => {
    assert.deepEqual(
      names([note("New Title", { recordedFile: "Old-Title.md" })], ["Old-Title.md", "New-Title.md", "New-Title-2.md"]),
      { "New Title": "New-Title-3.md" },
    );
  });

  test("a note created just now does not take over a file that is already there", () => {
    assert.deepEqual(names([note("Ideas", { isNew: true })], ["Ideas.md"]), { Ideas: "Ideas-2.md" });
    // unless the file says it is that note
    assert.deepEqual(names([note("Ideas", { isNew: true })], [{ name: "Ideas.md", title: "Ideas" }]), {
      Ideas: "Ideas.md",
    });
  });

  test("a name that another note's record still holds is not handed out, even with no file there", () => {
    const renamed = note("Alpha (old)", { recordedFile: "Alpha.md" });
    const created = note("Alpha", { isNew: true });
    assert.deepEqual(names([renamed, created]), { "Alpha (old)": "Alpha-(old).md", Alpha: "Alpha-2.md" });
    // Its own recorded name is still the note's to keep
    assert.deepEqual(names([note("Alpha", { recordedFile: "Alpha.md" })]), { Alpha: "Alpha.md" });
  });

  test("a note without a record owns the file at its plain name, as in the published version", () => {
    assert.deepEqual(names([note("Owner")], [{ name: "Owner.md", title: "Edited Title" }]), { Owner: "Owner.md" });
  });

  test("a numbered name skips the plain name of another note and files that are in the way", () => {
    assert.deepEqual(names([note("Plan"), note("plan"), note("Plan 2")], ["plan-3.md"]), {
      Plan: "Plan.md",
      "Plan 2": "Plan-2.md",
      plan: "plan-4.md",
    });
  });

  test("a numbered file that names the note is picked up again", () => {
    assert.deepEqual(names([note("Plan"), note("plan")], ["Plan.md", { name: "plan-2.md", title: "plan" }]), {
      Plan: "Plan.md",
      plan: "plan-2.md",
    });
  });

  test("the name is spelled the way the folder spells it", () => {
    assert.deepEqual(names([note("Ideas")], ["IDEAS.md"]), { Ideas: "IDEAS.md" });
  });

  test("two notes recorded on the same file do not both keep it", () => {
    const first = note("Same", { recordedFile: "Same.md" });
    const second = note("same", { recordedFile: "Same.md" });
    assert.deepEqual(names([first, second], ["Same.md"]), { Same: "Same.md", same: "same-2.md" });
  });

  test("notes that all slugify to nothing get separate files", () => {
    assert.deepEqual(names([note("日本語"), note("中文"), note("🎉"), note("🎉🎉")]), {
      日本語: "日本語.md",
      中文: "中文.md",
      "🎉": "🎉.md",
      "🎉🎉": "🎉🎉.md",
    });
  });

  test("numbered names of a very long title still fit and are kept", () => {
    const title = "a".repeat(252);
    const first = note(title);
    const second = note(title.toUpperCase());
    const assigned = names([first, second]);
    assert.equal(assigned[title], `${title}.md`);
    const numbered = assigned[title.toUpperCase()];
    assert.equal(Buffer.byteLength(numbered), 255);
    assert.match(numbered, /^A+-2\.md$/);
    // Once written, both notes stay where they are
    assert.deepEqual(
      names(
        [
          { ...first, recordedFile: `${title}.md` },
          { ...second, recordedFile: numbered },
        ],
        [`${title}.md`, numbered],
      ),
      assigned,
    );
  });

  test("on Windows a title with characters it rejects still gets a file", () => {
    assert.deepEqual(names([note('Notes: "Q3"'), note("Notes Q3")], [], "win32"), {
      'Notes: "Q3"': "Notes-Q3.md",
      "Notes Q3": "Notes-Q3-2.md",
    });
  });
});
