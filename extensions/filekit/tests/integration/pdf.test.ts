import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileKitError } from "../../src/lib/errors";
import { jxaError, runJxa } from "../../src/lib/native/jxa";
import {
  compressPdf,
  deletePages,
  extractPages,
  imagesToPdf,
  mergePdfs,
  pdfFormFields,
  pdfInfo,
  pdfText,
  pdfToImages,
  protectPdf,
  recognizeImages,
  recognizePdf,
  reorderPdf,
  rotatePages,
  searchablePdf,
  setPdfMetadata,
  splitPdf,
  stampPdf,
  unlockPdf,
} from "../../src/lib/pdf/kit";
import { MAKE_TEST_PDF } from "../../src/lib/pdf/scripts";
import { handlers, tempDir } from "../helpers";

async function makePdf(dir: string, name: string, pages: number, text = ""): Promise<string> {
  const path = join(dir, name);
  await runJxa(MAKE_TEST_PDF, { output: path, pages, text });
  return path;
}

const ctx = () => ({ handlers: handlers().handlers });
const pageTexts = async (path: string, passwords?: Record<string, string>) =>
  (await pdfText(path, { passwords })).map((t) => t.trim());
const created = (r: { status: string; path?: string }) => {
  if (r.status !== "created") throw new Error(`expected a created file, got ${r.status}`);
  return r.path as string;
};

describe("PDF page operations", () => {
  it("reads info and text", async () => {
    const dir = await tempDir();
    const a = await makePdf(dir, "a.pdf", 3);
    const [info] = await pdfInfo([a]);
    expect(info).toMatchObject({ pages: 3, locked: false, encrypted: false, width: 612, height: 792 });
    expect(await pageTexts(a)).toEqual(["Page 1", "Page 2", "Page 3"]);
    const [bad] = await pdfInfo([join(dir, "missing.pdf")]);
    expect(bad.error).toBeTruthy();
  });

  it("merges in order and keeps the sources", async () => {
    const dir = await tempDir();
    const a = await makePdf(dir, "a.pdf", 2, "A");
    const b = await makePdf(dir, "b.pdf", 1, "B");
    const out = created(await mergePdfs([b, a], ctx()));
    expect(out).toBe(join(dir, "b (merged).pdf"));
    expect(await pageTexts(out)).toEqual(["Page 1 B", "Page 1 A", "Page 2 A"]);
    expect((await readdir(dir)).sort()).toEqual(["a.pdf", "b (merged).pdf", "b.pdf"]);
    await expect(mergePdfs([a], ctx())).rejects.toThrow(/two PDFs/);
  });

  it("extracts, deletes and reorders pages", async () => {
    const dir = await tempDir();
    const a = await makePdf(dir, "doc.pdf", 4);
    const ex = created(await extractPages(a, [3, 1], ctx()));
    expect(ex).toBe(join(dir, "doc (pages 3, 1).pdf"));
    expect(await pageTexts(ex)).toEqual(["Page 3", "Page 1"]);
    const del = created(await deletePages(a, [2, 3], ctx()));
    expect(await pageTexts(del)).toEqual(["Page 1", "Page 4"]);
    await expect(deletePages(a, [1, 2, 3, 4], ctx())).rejects.toThrow(/every page/);
    const re = created(await reorderPdf(a, [4, 3, 2, 1], ctx()));
    expect(await pageTexts(re)).toEqual(["Page 4", "Page 3", "Page 2", "Page 1"]);
  });

  it("rotates only the chosen pages", async () => {
    const dir = await tempDir();
    const a = await makePdf(dir, "r.pdf", 3);
    const out = created(await rotatePages(a, [2], 90, ctx()));
    const rotations = await runJxa<number[]>(
      `ObjC.import("Quartz"); function main(i) { const d = $.PDFDocument.alloc.initWithURL(fileURL(i.p)); const r = []; for (let k = 0; k < d.pageCount; k++) r.push(Number(d.pageAtIndex(k).rotation)); return r; }`,
      { p: out },
    );
    expect(rotations).toEqual([0, 90, 0]);
  });

  it("splits into a folder of files", async () => {
    const dir = await tempDir();
    const a = await makePdf(dir, "big.pdf", 5);
    const folder = created(await splitPdf(a, [[1, 2], [3, 4], [5]], ctx()));
    expect(folder).toBe(join(dir, "big (split)"));
    expect((await readdir(folder)).sort()).toEqual(["big (page 5).pdf", "big (pages 1–2).pdf", "big (pages 3–4).pdf"]);
    expect(await pageTexts(join(folder, "big (pages 3–4).pdf"))).toEqual(["Page 3", "Page 4"]);
  });

  it("never overwrites an existing output", async () => {
    const dir = await tempDir();
    const a = await makePdf(dir, "x.pdf", 2);
    await writeFile(join(dir, "x (rotated).pdf"), "keep");
    const out = created(await rotatePages(a, [1], 180, ctx()));
    expect(out).toBe(join(dir, "x (rotated) 2.pdf"));
    expect(await readFile(join(dir, "x (rotated).pdf"), "utf8")).toBe("keep");
    expect((await readdir(dir)).filter((n) => n.startsWith(".filekit"))).toEqual([]);
  });
});

describe("PDF passwords", () => {
  it("protects, needs the password, and unlocks", async () => {
    const dir = await tempDir();
    const a = await makePdf(dir, "secret.pdf", 2);
    const locked = created(await protectPdf(a, "pa55", ctx()));
    const [info] = await pdfInfo([locked]);
    expect(info).toMatchObject({ locked: true, encrypted: true });
    await expect(extractPages(locked, [1], ctx())).rejects.toMatchObject({ code: "password-required" });
    await expect(extractPages(locked, [1], { ...ctx(), passwords: { [locked]: "nope" } })).rejects.toMatchObject({
      code: "wrong-password",
    });
    expect(await pageTexts(locked, { [locked]: "pa55" })).toEqual(["Page 1", "Page 2"]);
    const open = created(await unlockPdf(locked, "pa55", ctx()));
    expect((await pdfInfo([open]))[0]).toMatchObject({ locked: false, encrypted: false, pages: 2 });
    await expect(setPdfMetadata(locked, { title: "x" }, join(dir, "backups"))).rejects.toThrow(/password/);
  });
});

describe("PDF processing", () => {
  it("edits metadata in place with a backup", async () => {
    const dir = await tempDir();
    const a = await makePdf(dir, "meta.pdf", 1);
    const { backupPath } = await setPdfMetadata(
      a,
      { title: "Quarterly", author: "FileKit", keywords: ["q3", "report"] },
      join(dir, "backups"),
    );
    const [info] = await pdfInfo([a]);
    expect(info).toMatchObject({ title: "Quarterly", author: "FileKit", keywords: ["q3", "report"], pages: 1 });
    expect((await pdfInfo([backupPath]))[0].title).toBe("");
  });

  it("adds a watermark and page numbers as real text", async () => {
    const dir = await tempDir();
    const a = await makePdf(dir, "s.pdf", 2);
    const wm = created(await stampPdf(a, { watermark: { text: "DRAFT" } }, ctx()));
    expect((await pageTexts(wm))[0]).toContain("DRAFT");
    const nb = created(await stampPdf(a, { numbers: { format: "{n} of {total}", start: 1 } }, ctx()));
    const texts = await pageTexts(nb);
    expect(texts[0]).toContain("1 of 2");
    expect(texts[1]).toContain("2 of 2");
    await expect(stampPdf(a, {}, ctx())).rejects.toThrow(/Nothing/);
  });

  it("renders pages and turns images back into a PDF", async () => {
    const dir = await tempDir();
    const a = await makePdf(dir, "pics.pdf", 2);
    const folder = created(await pdfToImages(a, ctx(), { dpi: 72 }));
    const images = (await readdir(folder)).sort();
    expect(images).toEqual(["pics 1.png", "pics 2.png"]);
    const back = created(
      await imagesToPdf(
        images.map((n) => join(folder, n)),
        ctx(),
        { pageSize: "a4", margin: 36 },
      ),
    );
    expect((await pdfInfo([back]))[0]).toMatchObject({ pages: 2, width: 595.28, height: 841.89 });
    const jpg = created(await pdfToImages(a, ctx(), { dpi: 50, format: "jpeg", pages: [2] }));
    expect(await readdir(jpg)).toEqual(["pics 2.jpg"]);
  });

  it("compresses scanned pages only when the result is smaller", async () => {
    const dir = await tempDir();
    const text = await makePdf(dir, "text.pdf", 2);
    const pages = created(await pdfToImages(text, ctx(), { dpi: 300 }));
    const scanned = created(
      await imagesToPdf(
        (await readdir(pages)).sort().map((n) => join(pages, n)),
        ctx(),
        { pageSize: "letter", name: "scan.pdf" },
      ),
    );
    const r = await compressPdf(scanned, ctx(), { level: "small" });
    expect(r.after).toBeLessThan(r.before);
    const small = created(r.result);
    expect((await stat(small)).size).toBe(r.after);
    expect((await pdfInfo([small]))[0]).toMatchObject({ pages: 2, width: 612, height: 792 });
    await expect(compressPdf(text, ctx())).rejects.toThrow(/already as small/);
    expect((await readdir(dir)).filter((n) => n.startsWith(".filekit"))).toEqual([]);
  }, 120_000);

  it("lists no form fields for a plain PDF", async () => {
    const dir = await tempDir();
    expect(await pdfFormFields(await makePdf(dir, "f.pdf", 1))).toEqual([]);
  });
});

describe("Text recognition (Vision)", () => {
  it("reads text in images and scanned PDFs, and makes them searchable", { timeout: 180_000 }, async () => {
    const dir = await tempDir();
    const a = await makePdf(dir, "scan.pdf", 2, "Invoice");
    const folder = created(await pdfToImages(a, ctx(), { dpi: 150 }));
    const images = (await readdir(folder)).sort().map((n) => join(folder, n));
    const [first] = await recognizeImages([images[0]]);
    expect(first.text).toMatch(/Page 1 Invoice/i);

    const scanned = created(await imagesToPdf(images, ctx(), { name: "scanned.pdf" }));
    expect((await pageTexts(scanned)).join("")).toBe("");
    const texts = await recognizePdf(scanned);
    expect(texts[1]).toMatch(/Page 2 Invoice/i);
    const searchable = created(await searchablePdf(scanned, ctx()));
    expect((await pageTexts(searchable))[0]).toMatch(/Page 1 Invoice/i);
  });
});

describe("JXA errors", () => {
  it("maps helper failures to FileKit errors", () => {
    expect(jxaError("execution error: Error: FK[wrong-password]Wrong password for a.pdf (-2700)")).toMatchObject({
      code: "wrong-password",
      message: "Wrong password for a.pdf",
    });
    const plain = jxaError("osascript: execution error: Error: TypeError: x is undefined (-2700)");
    expect(plain).toBeInstanceOf(FileKitError);
    expect(plain.message).toBe("TypeError: x is undefined");
  });
});
