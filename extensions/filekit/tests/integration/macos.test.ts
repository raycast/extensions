import { readlink, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fingerprint } from "../../src/lib/filesystem/stat";
import { listXattrs, makeSymlink, permissionDetails, setDates } from "../../src/lib/macos/metadata";
import { buildSpotlightQuery, parseSearch } from "../../src/lib/macos/spotlight";
import { applyTagChange, readTags, writeTags } from "../../src/lib/macos/tags";
import { listVolumes } from "../../src/lib/macos/volumes";
import { createJournal } from "../../src/lib/operations/journal";
import { undoOperation } from "../../src/lib/operations/undo";
import { createMemoryStore, decodeDocument } from "../../src/lib/storage/versioned";
import { journalSpec } from "../../src/lib/operations/journal";
import { fakeTrash, handlers, tempDir } from "../helpers";

describe("Finder tags", () => {
  it("applies tag changes like Finder", () => {
    expect(applyTagChange(["Red", "Work"], { add: ["work", "Blue"] })).toEqual(["Red", "Work", "Blue"]);
    expect(applyTagChange(["Red", "Work"], { remove: ["red"] })).toEqual(["Work"]);
    expect(applyTagChange(["Red"], { replace: [" A ", "a", "B\n"] })).toEqual(["A", "B"]);
  });

  it("reads and writes tags, and Undo restores them", async () => {
    const dir = await tempDir();
    const file = join(dir, "t.txt");
    await writeFile(file, "x");
    await writeTags({ [file]: ["Red"] });
    expect(await readTags([file])).toEqual({ [file]: ["Red"] });
    await writeTags({ [file]: ["Red", "Work Stuff"] });
    const op = (await createJournal(createMemoryStore(), { enabled: true, maxEntries: 10 }).record({
      type: "metadata",
      label: "Tagged",
      items: [{ path: file, fingerprint: (await fingerprint(file))!, previous: { tags: ["Red"] } }],
    }))!;
    expect((await undoOperation(op, fakeTrash().trash)).status).toBe("undone");
    expect((await readTags([file]))[file]).toEqual(["Red"]);
  });
});

describe("dates, links and attributes", () => {
  it("sets modification and creation dates", async () => {
    const dir = await tempDir();
    const file = join(dir, "d.txt");
    await writeFile(file, "x");
    await setDates(file, { modifiedMs: Date.UTC(2020, 0, 2), createdMs: Date.UTC(2019, 5, 1) });
    const s = await stat(file);
    expect(s.mtimeMs).toBe(Date.UTC(2020, 0, 2));
    expect(s.birthtimeMs).toBe(Date.UTC(2019, 5, 1));
  });

  it("makes symbolic links with free names and lists attributes", async () => {
    const dir = await tempDir();
    const file = join(dir, "a.txt");
    await writeFile(file, "x");
    const first = await makeSymlink(file, handlers().handlers);
    const second = await makeSymlink(file, handlers().handlers);
    expect([first.path, second.path]).toEqual([join(dir, "a.txt link"), join(dir, "a.txt link 2")]);
    expect(await readlink(first.path)).toBe(file);
    await writeTags({ [file]: ["Blue"] });
    expect((await listXattrs(file)).map((x) => x.name)).toContain("com.apple.metadata:_kMDItemUserTags");
    expect((await permissionDetails(file)).owner.length).toBeGreaterThan(0);
  });

  it("keeps previous metadata in the journal", () => {
    const raw = JSON.stringify({
      version: 1,
      data: [
        {
          id: "x",
          type: "metadata",
          label: "m",
          timestamp: 1,
          status: "completed",
          undoable: true,
          items: [
            {
              path: "/a",
              fingerprint: { size: 1, mtimeMs: 1, ino: 1, dev: 1, isDirectory: false },
              previous: { tags: ["A", 3], comment: "c" },
            },
          ],
        },
      ],
    });
    expect(decodeDocument(raw, journalSpec)[0].items[0].previous).toEqual({ tags: ["A"], comment: "c" });
  });
});

describe("Spotlight search", () => {
  it("parses tokens and builds safe queries", () => {
    const q = parseSearch('report tag:Red tag:"Work Stuff" kind:pdf ext:.KEY in:~/Docs days:7', "/Users/me");
    expect(q).toMatchObject({
      text: "report",
      tags: ["Red", "Work Stuff"],
      kinds: ["PDFs"],
      extensions: ["key"],
      modifiedWithinDays: 7,
    });
    expect(q.scope.endsWith("/Docs")).toBe(true);
    expect(buildSpotlightQuery(q)).toBe(
      'kMDItemFSName == "*report*"cd && kMDItemUserTags == "Red"c && kMDItemUserTags == "Work Stuff"c && (kMDItemContentTypeTree == "com.adobe.pdf") && (kMDItemFSName == "*.key"c) && kMDItemFSContentChangeDate >= $time.today(-7)',
    );
    expect(buildSpotlightQuery(parseSearch('a"b*c\\'))).toBe('kMDItemFSName == "*abc*"cd');
    expect(buildSpotlightQuery(parseSearch(""))).toBeUndefined();
  });

  it("lists mounted volumes", async () => {
    const volumes = await listVolumes();
    expect(volumes.length).toBeGreaterThan(0);
    expect(volumes.some((v) => v.total > 0)).toBe(true);
  });
});
