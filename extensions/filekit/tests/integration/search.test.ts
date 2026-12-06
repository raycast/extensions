import { execFile } from "node:child_process";
import { mkdir, readFile, symlink, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { findBrokenLinks, findIdenticalFolders } from "../../src/lib/analyze/cleanup";
import { runJxa } from "../../src/lib/native/jxa";
import {
  type AdvancedQuery,
  describeQuery,
  exportResults,
  runAdvancedSearch,
  smartFolderPlist,
  toSpotlightQuery,
  validateAdvancedQuery,
  validateQuery,
} from "../../src/lib/search/query";
import { newSavedSearch, savedSearchesSpec, validateSavedSearches } from "../../src/lib/search/saved";
import {
  editDistance,
  hamming,
  imageHashes,
  normalizeName,
  similarImageGroups,
  similarNameGroups,
  similarity,
} from "../../src/lib/search/similar";
import { decodeDocument } from "../../src/lib/storage/versioned";
import { compressItems } from "../../src/lib/archive/archive";
import { handlers, tempDir } from "../helpers";

const run = promisify(execFile);
const DAY = 86_400_000;

async function fixture() {
  const dir = await tempDir();
  await mkdir(join(dir, "docs"));
  await mkdir(join(dir, "node_modules"));
  await writeFile(join(dir, "invoice-2024.pdf"), "x".repeat(2000));
  await writeFile(join(dir, "docs", "Invoice March.txt"), "Total due: 42 EUR\nthanks");
  await writeFile(join(dir, "docs", "notes.md"), "# notes\nnothing here");
  await writeFile(join(dir, "node_modules", "invoice.js"), "module.exports = 1");
  await writeFile(join(dir, ".hidden-invoice"), "secret");
  const old = (Date.now() - 400 * DAY) / 1000;
  await utimes(join(dir, "docs", "notes.md"), old, old);
  return dir;
}

const q = (dir: string, conditions: AdvancedQuery["conditions"], match: "all" | "any" = "all"): AdvancedQuery => ({
  folders: [dir],
  match,
  conditions,
});
const names = (r: { hits: { path: string }[] }) => r.hits.map((h) => h.path.split("/").pop()).sort();

describe("advanced search", () => {
  it("matches all or any conditions by scanning", async () => {
    const dir = await fixture();
    const name = await runAdvancedSearch(q(dir, [{ field: "name", op: "contains", value: "invoice" }]), {
      forceScan: true,
    });
    expect(name.engine).toBe("scan");
    expect(names(name)).toEqual(["Invoice March.txt", "invoice-2024.pdf", "invoice.js"]);
    const both = await runAdvancedSearch(
      q(dir, [
        { field: "name", op: "contains", value: "invoice" },
        { field: "path", op: "excludes", value: "node_modules" },
        { field: "size", op: "gt", bytes: 1000 },
      ]),
      { forceScan: true },
    );
    expect(names(both)).toEqual(["invoice-2024.pdf"]);
    expect(both.totalBytes).toBe(2000);
    const any = await runAdvancedSearch(
      q(
        dir,
        [
          { field: "extension", values: ["md"] },
          { field: "kind", values: ["PDFs"] },
        ],
        "any",
      ),
      { forceScan: true },
    );
    expect(names(any)).toEqual(["invoice-2024.pdf", "notes.md"]);
    const hidden = await runAdvancedSearch(
      { ...q(dir, [{ field: "name", op: "starts", value: ".hidden" }]), includeHidden: true },
      { forceScan: true },
    );
    expect(names(hidden)).toEqual([".hidden-invoice"]);
  });

  it("searches dates, contents, regex and checksums", async () => {
    const dir = await fixture();
    const old = await runAdvancedSearch(q(dir, [{ field: "modified", op: "older", days: 365 }]));
    expect(names(old)).toEqual(["notes.md"]);
    const content = await runAdvancedSearch(q(dir, [{ field: "content", op: "regex", value: "total due: \\d+" }]));
    expect(names(content)).toEqual(["Invoice March.txt"]);
    expect(content.hits[0].detail).toBe("Total due: 42 EUR");
    const regex = await runAdvancedSearch(q(dir, [{ field: "name", op: "regex", value: "^invoice-\\d{4}" }]));
    expect(names(regex)).toEqual(["invoice-2024.pdf"]);
    const { stdout } = await run("/usr/bin/shasum", ["-a", "256", join(dir, "docs", "notes.md")]);
    const sum = await runAdvancedSearch(q(dir, [{ field: "checksum", value: stdout.split(" ")[0] }]));
    expect(names(sum)).toEqual(["notes.md"]);
  });

  it("finds names inside archives", async () => {
    const dir = await fixture();
    await compressItems([join(dir, "docs")], handlers().handlers);
    const r = await runAdvancedSearch(q(dir, [{ field: "archive-entry", value: "march" }]));
    expect(names(r)).toHaveLength(1);
    expect(names(r)[0]).toMatch(/\.zip$/);
    expect(r.hits[0].detail).toContain("Invoice March.txt");
  });

  it("builds Spotlight queries only when Spotlight can answer", () => {
    expect(
      toSpotlightQuery(
        q("/x", [
          { field: "name", op: "contains", value: 'in"v*' },
          { field: "size", op: "gt", bytes: 1e6 },
          { field: "modified", op: "within", days: 7 },
          { field: "kind", values: ["PDFs", "Images"] },
        ]),
      ),
    ).toBe(
      'kMDItemFSName == "*inv*"cd && kMDItemFSSize > 1000000 && kMDItemFSContentChangeDate >= $time.today(-7) && (kMDItemContentTypeTree == "com.adobe.pdf" || kMDItemContentTypeTree == "public.image")',
    );
    expect(
      toSpotlightQuery(
        q(
          "/x",
          [
            { field: "tag", value: "Red" },
            { field: "extension", values: ["md"] },
          ],
          "any",
        ),
      ),
    ).toBe('kMDItemUserTags == "Red"c || (kMDItemFSName == "*.md"c)');
    expect(toSpotlightQuery(q("/x", [{ field: "path", op: "excludes", value: "x" }]))).toBeUndefined();
    expect(toSpotlightQuery(q("/x", [{ field: "name", op: "regex", value: "x" }]))).toBeUndefined();
  });

  it("validates, describes and stores queries", () => {
    expect(validateQuery({ folders: [], match: "all", conditions: [] })).toMatch(/folder/);
    expect(validateQuery(q("/x", []))).toMatch(/condition/);
    expect(validateQuery(q("/x", [{ field: "name", op: "regex", value: "(" }]))).toMatch(/valid pattern/);
    expect(validateQuery(q("/x", [{ field: "checksum", value: "abc" }]))).toMatch(/checksum/);
    const query = q("/x", [
      { field: "extension", values: ["pdf"] },
      { field: "modified", op: "older", days: 30 },
    ]);
    expect(describeQuery(query)).toBe("extension is pdf and modified more than 30 days ago");
    expect(
      validateAdvancedQuery({ ...query, conditions: [...query.conditions, { field: "evil" }], __proto__: {} }),
    ).toEqual(query);
    expect(validateAdvancedQuery({ folders: ["relative"], conditions: query.conditions })).toBeUndefined();
    const saved = newSavedSearch("Old PDFs", query);
    expect(validateSavedSearches([saved, { id: "x", name: "y", query }])).toEqual([saved]);
    expect(decodeDocument(JSON.stringify({ version: 1, data: [saved] }), savedSearchesSpec)).toEqual([saved]);
  });

  it("exports results and writes a valid Smart Folder", async () => {
    const hits = [{ path: '/a/b, "c".txt', size: 3, mtimeMs: 0, isDir: false, detail: "x|y" }];
    expect(exportResults(hits, "csv")).toBe(
      'name,folder,path,size,modified,match\n"b, ""c"".txt",/a,"/a/b, ""c"".txt",3,1970-01-01T00:00:00.000Z,x|y\n',
    );
    expect(JSON.parse(exportResults(hits, "json"))[0]).toMatchObject({ name: 'b, "c".txt', size: "3" });
    expect(exportResults(hits, "md")).toContain('| b, "c".txt | /a | 3 | 1970-01-01 |');
    const plist = smartFolderPlist(q("/Users/me/Docs & Stuff", [{ field: "extension", values: ["pdf"] }]));
    expect(plist).toContain("<string>/Users/me/Docs &amp; Stuff</string>");
    const dir = await tempDir();
    await writeFile(join(dir, "s.savedSearch"), plist as string);
    await expect(run("/usr/bin/plutil", ["-lint", join(dir, "s.savedSearch")])).resolves.toBeTruthy();
    expect(smartFolderPlist(q("/x", [{ field: "path", op: "contains", value: "x" }]))).toBeUndefined();
  });
});

describe("similar files", () => {
  it("normalizes copy markers and measures similarity", () => {
    expect(normalizeName("Report (1).pdf")).toBe("report");
    expect(normalizeName("Report copy 2.pdf")).toBe("report");
    expect(normalizeName("Report_final.docx")).toBe("report");
    expect(normalizeName("Report-v3.docx")).toBe("report");
    expect(editDistance("kitten", "sitting")).toBe(3);
    expect(similarity("abc", "abc")).toBe(1);
    expect(hamming("1010", "1001")).toBe(2);
    expect(
      similarNameGroups([
        "/a/Report.pdf",
        "/a/Report (1).pdf",
        "/b/report_final.docx",
        "/a/Budget.xlsx",
        "/a/Budgets.xlsx",
        "/a/zz.txt",
      ]),
    ).toEqual([
      ["/a/Report.pdf", "/a/Report (1).pdf", "/b/report_final.docx"],
      ["/a/Budget.xlsx", "/a/Budgets.xlsx"],
    ]);
  });

  it("groups visually similar images", { timeout: 60_000 }, async () => {
    const dir = await tempDir();
    const draw = (out: string, size: number, flip: boolean) =>
      runJxa(
        `ObjC.import("AppKit");
        function main(i) {
          const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, i.size, i.size, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
          for (let y = 0; y < i.size; y++) for (let x = 0; x < i.size; x++) {
            const v = i.flip ? 1 - x / i.size : x / i.size;
            rep.setColorAtXY($.NSColor.colorWithDeviceRedGreenBlueAlpha(v, v, v, 1), x, y);
          }
          rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $()).writeToFileAtomically(i.out, false);
          return true;
        }`,
        { out, size, flip },
      );
    await draw(join(dir, "a.png"), 120, false);
    await draw(join(dir, "a-small.png"), 60, false);
    await draw(join(dir, "b.png"), 120, true);
    const hashes = await imageHashes([
      join(dir, "a.png"),
      join(dir, "a-small.png"),
      join(dir, "b.png"),
      join(dir, "nope.png"),
    ]);
    expect(hashes.size).toBe(3);
    expect(similarImageGroups(hashes)).toEqual([[join(dir, "a.png"), join(dir, "a-small.png")]]);
  });
});

describe("cleanup finders", () => {
  it("finds broken links and identical folders", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "real.txt"), "x");
    await symlink(join(dir, "real.txt"), join(dir, "ok-link"));
    await symlink(join(dir, "gone.txt"), join(dir, "broken-link"));
    const broken = await findBrokenLinks(dir);
    expect(broken.entries.map((e) => e.name)).toEqual(["broken-link"]);

    for (const name of ["photos", "photos backup", "other"]) {
      await mkdir(join(dir, name, "sub"), { recursive: true });
      await writeFile(join(dir, name, "a.jpg"), "same bytes");
      await writeFile(join(dir, name, "sub", "b.jpg"), name === "other" ? "diff bytes" : "more bytes");
    }
    const { groups } = await findIdenticalFolders(dir);
    expect(groups.map((g) => g.map((f) => f.name).sort())).toEqual([["photos", "photos backup"]]);
    expect(await readFile(join(dir, "other", "sub", "b.jpg"), "utf8")).toBe("diff bytes");
  });
});
