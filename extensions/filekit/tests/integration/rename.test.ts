import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fingerprint } from "../../src/lib/filesystem/stat";
import { createJournal } from "../../src/lib/operations/journal";
import { undoOperation } from "../../src/lib/operations/undo";
import {
  applyCase,
  DEFAULT_RULES,
  planRenames,
  type RenameItem,
  type RenameRules,
  summarizePlan,
} from "../../src/lib/rename/plan";
import { relocateAll } from "../../src/lib/rename/relocate";
import { createMemoryStore } from "../../src/lib/storage/versioned";
import { fakeTrash, tempDir } from "../helpers";

const files = (dir: string, names: string[]): RenameItem[] =>
  names.map((n) => ({ path: join(dir, n), isDirectory: false }));
const rules = (r: Partial<RenameRules>): RenameRules => ({ ...DEFAULT_RULES, ...r });
const now = new Date(2026, 11, 2);

describe("planRenames", () => {
  const dir = "/x";
  const listing = (names: string[]) => new Map([[dir, names]]);

  it("finds and replaces in the base name only", () => {
    const plan = planRenames(files(dir, ["IMG_001.JPG", "notes.img.txt"]), rules({ find: "img", replace: "photo" }), {
      listing: listing([]),
      now,
    });
    expect(plan.map((p) => p.newName)).toEqual(["photo_001.JPG", "notes.photo.txt"]);
  });

  it("supports regex with groups and reports invalid patterns", () => {
    const ok = planRenames(
      files(dir, ["2026-12-02 report.pdf"]),
      rules({ find: "^(\\d+)-(\\d+)-(\\d+) ", replace: "$3.$2.$1 ", useRegex: true }),
      {
        listing: listing([]),
        now,
      },
    );
    expect(ok[0].newName).toBe("02.12.2026 report.pdf");
    const bad = planRenames(files(dir, ["a.txt"]), rules({ find: "(", useRegex: true }), { listing: listing([]), now });
    expect(bad[0]).toMatchObject({ status: "error", reason: expect.stringMatching(/Invalid pattern/) });
  });

  it("numbers with padding, start and step, plus date and parent tokens", () => {
    const plan = planRenames(
      files(dir, ["a.png", "b.png", "c.png"]),
      rules({ template: "Trip {n} {date}", start: 9, step: 1, pad: 3 }),
      {
        listing: listing([]),
        now,
      },
    );
    expect(plan.map((p) => p.newName)).toEqual([
      "Trip 009 2026-12-02.png",
      "Trip 010 2026-12-02.png",
      "Trip 011 2026-12-02.png",
    ]);
    expect(
      planRenames(files(dir, ["a.png"]), rules({ template: "{parent}-{name}" }), { listing: listing([]), now })[0]
        .newName,
    ).toBe("x-a.png");
  });

  it("changes, lower-cases and removes extensions, but never on folders", () => {
    const items: RenameItem[] = [...files(dir, ["A.JPEG"]), { path: join(dir, "Folder.v2"), isDirectory: true }];
    expect(
      planRenames(items, rules({ extensionMode: "change", newExtension: ".jpg" }), { listing: listing([]), now }).map(
        (p) => p.newName,
      ),
    ).toEqual(["A.jpg", "Folder.v2"]);
    expect(planRenames(items, rules({ extensionMode: "lower" }), { listing: listing([]), now })[0].newName).toBe(
      "A.jpeg",
    );
    expect(planRenames(items, rules({ extensionMode: "remove" }), { listing: listing([]), now })[0].newName).toBe("A");
  });

  it("flags duplicate targets, existing names and invalid names", () => {
    const plan = planRenames(files(dir, ["a.txt", "b.txt", "c.txt"]), rules({ template: "same" }), {
      listing: listing(["a.txt", "b.txt", "c.txt"]),
      now,
    });
    expect(plan.every((p) => p.status === "error")).toBe(true);
    const taken = planRenames(files(dir, ["a.txt"]), rules({ prefix: "old-" }), {
      listing: listing(["a.txt", "OLD-a.txt"]),
      now,
    });
    expect(taken[0]).toMatchObject({ status: "error", reason: "“old-a.txt” already exists" });
    const invalid = planRenames(files(dir, ["a.txt"]), rules({ prefix: "x/" }), { listing: listing([]), now });
    expect(invalid[0].status).toBe("error");
  });

  it("allows swaps within the batch and case-only renames", () => {
    const swap = planRenames(files(dir, ["a.txt"]), rules({ find: "a", replace: "b" }), {
      listing: listing(["a.txt", "b.txt"]),
      now,
    });
    expect(swap[0].status).toBe("error");
    const caseOnly = planRenames(files(dir, ["readme.md"]), rules({ caseMode: "upper" }), {
      listing: listing(["readme.md"]),
      now,
    });
    expect(caseOnly[0]).toMatchObject({ status: "ok", newName: "README.md" });
    expect(summarizePlan(caseOnly)).toEqual({ ok: 1, unchanged: 0, errors: 0 });
  });

  it("converts case styles", () => {
    expect(applyCase("my File name", "title")).toBe("My File Name");
    expect(applyCase("MY FILE", "sentence")).toBe("My file");
    expect(applyCase("My File_name", "kebab")).toBe("my-file-name");
    expect(applyCase("myFile name", "snake")).toBe("my_file_name");
    expect(applyCase("my-file name", "camel")).toBe("myFileName");
  });
});

describe("relocateAll", () => {
  it("swaps two files and does case-only renames", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a"), "A");
    await writeFile(join(dir, "b"), "B");
    await writeFile(join(dir, "readme"), "R");
    const result = await relocateAll([
      { from: join(dir, "a"), to: join(dir, "b") },
      { from: join(dir, "b"), to: join(dir, "a") },
      { from: join(dir, "readme"), to: join(dir, "README") },
    ]);
    expect(result.failed).toEqual([]);
    expect(await readFile(join(dir, "a"), "utf8")).toBe("B");
    expect(await readFile(join(dir, "b"), "utf8")).toBe("A");
    expect((await readdir(dir)).sort()).toEqual(["README", "a", "b"]);
  });

  it("puts an item back when its target appeared meanwhile", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a"), "A");
    await writeFile(join(dir, "taken"), "T");
    const result = await relocateAll([{ from: join(dir, "a"), to: join(dir, "taken") }]);
    expect(result.done).toEqual([]);
    expect(result.failed[0].reason).toMatch(/already exists/);
    expect((await readdir(dir)).sort()).toEqual(["a", "taken"]);
  });

  it("undoes a batch rename that swapped names", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "f"));
    await writeFile(join(dir, "a"), "A");
    await writeFile(join(dir, "b"), "B");
    await relocateAll([
      { from: join(dir, "a"), to: join(dir, "b") },
      { from: join(dir, "b"), to: join(dir, "a") },
    ]);
    const journal = createJournal(createMemoryStore(), { enabled: true, maxEntries: 10 });
    const op = (await journal.record({
      type: "rename",
      label: "Renamed 2 items",
      items: [
        { path: join(dir, "b"), originalPath: join(dir, "a"), fingerprint: (await fingerprint(join(dir, "b")))! },
        { path: join(dir, "a"), originalPath: join(dir, "b"), fingerprint: (await fingerprint(join(dir, "a")))! },
      ],
    }))!;
    const result = await undoOperation(op, fakeTrash().trash);
    expect(result.status).toBe("undone");
    expect(await readFile(join(dir, "a"), "utf8")).toBe("A");
    expect(await readFile(join(dir, "b"), "utf8")).toBe("B");
  });
});
