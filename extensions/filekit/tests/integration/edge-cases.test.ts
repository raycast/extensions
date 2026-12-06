import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { suggestNames } from "../../src/lib/intelligence/smart";
import { runJxa } from "../../src/lib/native/jxa";
import { pdfToImages } from "../../src/lib/pdf/kit";
import { MAKE_TEST_PDF } from "../../src/lib/pdf/scripts";
import { scanPaths } from "../../src/lib/security/secrets";
import { VERSIONS_DIR } from "../../src/lib/sync/compare";
import { executeSync } from "../../src/lib/sync/execute";
import type { SyncAction } from "../../src/lib/sync/plan";
import { handlers, tempDir } from "../helpers";

const action = (kind: SyncAction["kind"], rel: string, extra: Partial<SyncAction> = {}): SyncAction => ({
  kind,
  rel,
  from: "a",
  to: "b",
  isDir: false,
  bytes: 1,
  ...extra,
});

describe("sync executor edge cases", () => {
  it("creates nested folders, refuses to overwrite, restores on failure and keeps both", async () => {
    const root = await tempDir();
    const a = join(root, "a");
    const b = join(root, "b");
    await mkdir(join(a, "x", "y"), { recursive: true });
    await mkdir(b);
    await writeFile(join(a, "x", "y", "deep.txt"), "deep");
    await writeFile(join(a, "taken.txt"), "new");
    await writeFile(join(b, "taken.txt"), "old");
    await writeFile(join(a, "gone.txt"), "will vanish");
    await writeFile(join(b, "gone.txt"), "keep me");
    await writeFile(join(a, "both.txt"), "from a");
    await writeFile(join(b, "both.txt"), "from b");
    await rm(join(a, "gone.txt"));
    const r = await executeSync(
      [
        action("copy", "x/y/deep.txt"),
        action("copy", "taken.txt"),
        action("replace", "gone.txt"),
        action("copy-both", "both.txt"),
        action("skip", "ignored.txt"),
      ],
      { a, b },
      { handlers: handlers().handlers },
    );
    expect(await readFile(join(b, "x", "y", "deep.txt"), "utf8")).toBe("deep");
    expect(r.createdFolders).toEqual([join(b, "x"), join(b, "x", "y")]);
    expect(r.failed.map((f) => f.rel).sort()).toEqual(["gone.txt", "taken.txt"]);
    expect(await readFile(join(b, "taken.txt"), "utf8")).toBe("old");
    expect(await readFile(join(b, "gone.txt"), "utf8")).toBe("keep me");
    expect(await readFile(join(b, "both (from source).txt"), "utf8")).toBe("from a");
    expect(r.done).toBe(2);
    const versions = await readdir(join(b, VERSIONS_DIR)).catch(() => []);
    for (const run of versions) expect(await readdir(join(b, VERSIONS_DIR, run))).toEqual([]);
  });

  it("stops when cancelled", async () => {
    const root = await tempDir();
    await mkdir(join(root, "a"));
    await mkdir(join(root, "b"));
    await writeFile(join(root, "a", "f.txt"), "x");
    const controller = new AbortController();
    controller.abort();
    await expect(
      executeSync(
        [action("copy", "f.txt")],
        { a: join(root, "a"), b: join(root, "b") },
        { handlers: handlers().handlers, signal: controller.signal },
      ),
    ).rejects.toThrow(/Cancelled/);
  });
});

describe("secret scanning at scale", () => {
  it("reports progress, respects the file limit, and ranks the worst first", async () => {
    const dir = await tempDir();
    for (let i = 0; i < 60; i += 1) await writeFile(join(dir, `f${String(i).padStart(2, "0")}.txt`), "nothing");
    await writeFile(join(dir, "a-mail.txt"), "contact me@example.org");
    await writeFile(join(dir, "z-key.txt"), "-----BEGIN RSA PRIVATE KEY-----");
    const progress: number[] = [];
    const r = await scanPaths([dir, join(dir, "missing")], { personal: true, onProgress: (n) => progress.push(n) });
    expect(r.scanned).toBe(62);
    expect(progress).toEqual([50]);
    expect(r.files.map((f) => f.path.split("/").pop())).toEqual(["z-key.txt", "a-mail.txt"]);
    expect((await scanPaths([dir], { maxFiles: 10 })).scanned).toBe(10);
  });
});

describe("smart rename from images", () => {
  it("names a screenshot after the text in it", { timeout: 120_000 }, async () => {
    const dir = await tempDir();
    const pdf = join(dir, "shot.pdf");
    await runJxa(MAKE_TEST_PDF, { output: pdf, pages: 1, text: "Quarterly Plan" });
    const folder = await pdfToImages(pdf, { handlers: handlers().handlers }, { dpi: 120 });
    if (folder.status !== "created") throw new Error("no images");
    const [png] = await readdir(folder.path);
    const [s] = await suggestNames([join(folder.path, png)]);
    expect(s).toMatchObject({ from: "text in the image" });
    expect(s.name).toMatch(/^Page 1 Quarterly Plan\.png$/i);
  });
});

describe("privacy report details", () => {
  it("finds Office authors, download sources and tags", { timeout: 60_000 }, async () => {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const { inspectPrivacy, officeProperties } = await import("../../src/lib/security/inspect");
    const { writeTags } = await import("../../src/lib/macos/tags");
    const run = promisify(execFile);
    const dir = await tempDir();
    const parts = join(dir, "parts");
    await mkdir(join(parts, "docProps"), { recursive: true });
    await writeFile(
      join(parts, "docProps", "core.xml"),
      "<cp:coreProperties><dc:creator>Jane Doe</dc:creator><cp:lastModifiedBy>John Roe</cp:lastModifiedBy><dc:title>Plan</dc:title></cp:coreProperties>",
    );
    await writeFile(
      join(parts, "docProps", "app.xml"),
      "<Properties><Company>ACME</Company><Manager>Max</Manager><Application>Word</Application></Properties>",
    );
    const docx = join(dir, "plan.docx");
    await run("/usr/bin/zip", ["-qr", docx, "docProps"], { cwd: parts });
    expect(await officeProperties(docx)).toEqual({
      creator: "Jane Doe",
      lastModifiedBy: "John Roe",
      title: "Plan",
      company: "ACME",
      manager: "Max",
      application: "Word",
    });
    await run("/usr/bin/xattr", ["-w", "com.apple.metadata:kMDItemWhereFroms", "x", docx]);
    await writeTags({ [docx]: ["Work"] });
    const labels = (await inspectPrivacy(docx)).findings.map((f) => `${f.label}: ${f.value}`);
    expect(labels).toEqual(
      expect.arrayContaining([
        "Author: Jane Doe",
        "Last edited by: John Roe",
        "Company: ACME",
        "Manager: Max",
        "Downloaded from: a download source",
        "Tags: Work",
      ]),
    );
  });
});

describe("stored profiles and rules reject bad data", () => {
  it("validates every field and round-trips through the stores", async () => {
    const { createMemoryStore } = await import("../../src/lib/storage/versioned");
    const { createProfileStore, createStateStore, newProfile, validateProfiles } =
      await import("../../src/lib/sync/profiles");
    const { createLastRuleStore, createRuleStore, newRuleId, validateRule } =
      await import("../../src/lib/organize/rules");
    const p = newProfile({
      name: "Backup",
      source: "/a",
      dest: "/b",
      mode: "two-way",
      method: "checksum",
      conflicts: "keep-both",
      ignore: ["x", 3 as never],
    });
    expect(
      validateProfiles([
        p,
        { ...p, name: " " },
        { ...p, source: "a" },
        { ...p, dest: 1 },
        { ...p, mode: "weird", conflicts: "nope", method: "x", lastRun: 5 },
        "junk",
      ]),
    ).toEqual([
      { ...p, ignore: ["x"] },
      { ...p, mode: "update", conflicts: "skip", method: "quick", ignore: ["x"], lastRun: 5 },
    ]);
    const storage = createMemoryStore();
    await createProfileStore(storage).write([p]);
    expect(await createProfileStore(storage).read()).toHaveLength(1);
    await createStateStore(storage, p.id).write({ "a.txt": { size: 1, mtimeMs: 2 } });
    expect(await createStateStore(storage, p.id).read()).toEqual({ "a.txt": { size: 1, mtimeMs: 2 } });
    const rule = { id: newRuleId(), name: "R", destination: "{kind}", filter: {} };
    expect(validateRule(rule)).toMatchObject({ name: "R" });
    expect(validateRule({ ...rule, name: "" })).toBeUndefined();
    expect(validateRule({ ...rule, destination: "x".repeat(300) })).toBeUndefined();
    await createRuleStore(storage).write([validateRule(rule)!]);
    expect(await createRuleStore(storage).read()).toHaveLength(1);
    await createLastRuleStore(storage).write({ "/x": "preset-by-type" });
    expect(await createLastRuleStore(storage).read()).toEqual({ "/x": "preset-by-type" });
  });
});

describe("plain-language plans: more phrasings", () => {
  it("understands extensions, small files, recent files, copies and known folders", async () => {
    const { homedir } = await import("node:os");
    const { planFromRules, safeFolder, validatePlan } = await import("../../src/lib/intelligence/plan");
    const folder = join(homedir(), "Work");
    expect(planFromRules("copy .csv files to the desktop folder", { folder }).steps[0]).toMatchObject({
      type: "copy",
      destination: join(homedir(), "Desktop"),
      when: { extensions: ["csv"] },
    });
    expect(planFromRules("zip files smaller than 2 MB from the last 3 days", { folder }).steps[0]).toMatchObject({
      type: "compress",
      when: { maxBytes: 2_000_000, newerThanDays: 3 },
    });
    expect(planFromRules("review screenshots from this week", { folder }).steps[0]).toMatchObject({
      when: { newerThanDays: 7 },
    });
    expect(safeFolder("relative/path", [homedir()])).toBeUndefined();
    expect(validatePlan(null, { folder }).problems).toEqual(["The plan is empty"]);
    expect(validatePlan({ steps: [{ type: "move", destination: "" }] }, { folder }).problems).toEqual([
      "Step 1 (move) wasn't valid and was left out",
      "Nothing in the plan can be done",
    ]);
  });
});

describe("sanitizing protected PDFs", () => {
  it("copies them unchanged and says their details were kept", { timeout: 60_000 }, async () => {
    const { protectPdf } = await import("../../src/lib/pdf/kit");
    const { sanitizeFile } = await import("../../src/lib/security/sanitize");
    const dir = await tempDir();
    const pdf = join(dir, "s.pdf");
    await runJxa(MAKE_TEST_PDF, { output: pdf, pages: 1, text: "" });
    const locked = await protectPdf(pdf, "password1", { handlers: handlers().handlers });
    if (locked.status !== "created") throw new Error("not created");
    const out = join(dir, "out");
    await mkdir(out);
    const item = await sanitizeFile(locked.path, out);
    expect(item).toMatchObject({ note: "Password-protected: details kept", removed: ["extended attributes"] });
    expect((await readFile(item.output)).equals(await readFile(locked.path))).toBe(true);
  });
});
