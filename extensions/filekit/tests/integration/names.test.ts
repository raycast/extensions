import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFile } from "../../src/lib/filesystem/create";
import { nameKey } from "../../src/lib/filesystem/names";
import { renameSafely } from "../../src/lib/filesystem/transfer";
import { planIntoFolder } from "../../src/lib/organize/execute";
import { DEFAULT_RULES, planRenames } from "../../src/lib/rename/plan";
import { relocateAll } from "../../src/lib/rename/relocate";
import { handlers, tempDir } from "../helpers";

const run = promisify(execFile);
const NFC = "café.txt";
const NFD = "café.txt";

describe("names that macOS treats as the same", () => {
  it("keys ignore case and Unicode normalization", () => {
    expect(NFC).not.toBe(NFD);
    expect(nameKey(NFC)).toBe(nameKey(NFD));
    expect(nameKey("Report.PDF")).toBe(nameKey("report.pdf"));
  });

  it("the rename planner sees a decomposed name as taken", () => {
    const plan = planRenames(
      [{ path: "/x/menu.txt", isDirectory: false }],
      { ...DEFAULT_RULES, find: "menu", replace: "café" },
      { listing: new Map([["/x", ["menu.txt", NFD]]]) },
    );
    expect(plan[0]).toMatchObject({ status: "error" });
  });

  it("moving into a folder gives a free name next to a decomposed twin", async () => {
    const src = await tempDir();
    const dest = await tempDir();
    await writeFile(join(src, NFC), "new");
    await writeFile(join(dest, NFD), "old");
    const plan = await planIntoFolder([join(src, NFC)], dest);
    expect(plan[0].toName.normalize("NFC")).toBe("café 2.txt");
  });

  it("creating a file next to a decomposed twin keeps both", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, NFD), "old");
    const { handlers: h } = handlers();
    const r = await createFile({ dir, name: NFC, content: "new" }, h);
    expect(r.path.normalize("NFC")).toBe(join(dir, "café 2.txt"));
    expect(await readFile(join(dir, NFD), "utf8")).toBe("old");
  });
});

describe("on a case-sensitive volume", () => {
  let mount = "";
  let dir = "";

  beforeAll(async () => {
    // Not tempDir(): that is removed after each test, while the image stays mounted for the suite.
    dir = await mkdtemp(join(tmpdir(), "file-kit-cs-"));
    const image = join(dir, "cs.dmg");
    mount = join(dir, "mnt");
    try {
      await run("hdiutil", [
        "create",
        "-quiet",
        "-size",
        "16m",
        "-fs",
        "Case-sensitive APFS",
        "-volname",
        "FKCS",
        image,
      ]);
      await run("hdiutil", ["attach", "-quiet", "-nobrowse", "-mountpoint", mount, image]);
    } catch {
      mount = "";
    }
  }, 60_000);

  afterAll(async () => {
    if (mount) await run("hdiutil", ["detach", "-quiet", "-force", mount]).catch(() => undefined);
    await rm(dir, { recursive: true, force: true });
  }, 60_000);

  it("never replaces a file whose name differs only by case", async (ctx) => {
    if (!mount) ctx.skip();
    await writeFile(join(mount, "a.txt"), "lower");
    await writeFile(join(mount, "A.txt"), "upper");
    await expect(renameSafely(join(mount, "a.txt"), join(mount, "A.txt"))).rejects.toThrow();
    expect(await readFile(join(mount, "A.txt"), "utf8")).toBe("upper");
    expect(await readFile(join(mount, "a.txt"), "utf8")).toBe("lower");
  });

  it("does case-only renames and swaps", async (ctx) => {
    if (!mount) ctx.skip();
    await writeFile(join(mount, "b.txt"), "b");
    await renameSafely(join(mount, "b.txt"), join(mount, "B.txt"));
    await writeFile(join(mount, "x.txt"), "x");
    await writeFile(join(mount, "y.txt"), "y");
    const r = await relocateAll([
      { from: join(mount, "x.txt"), to: join(mount, "y.txt") },
      { from: join(mount, "y.txt"), to: join(mount, "x.txt") },
    ]);
    expect(r.failed).toEqual([]);
    const names = await readdir(mount);
    expect(names).toContain("B.txt");
    expect(names).not.toContain("b.txt");
    expect(await readFile(join(mount, "x.txt"), "utf8")).toBe("y");
  });

  it("creating a file never touches a different-case twin", async (ctx) => {
    if (!mount) ctx.skip();
    await writeFile(join(mount, "Notes.md"), "keep");
    const { handlers: h } = handlers();
    const r = await createFile({ dir: mount, name: "notes.md", content: "new" }, h);
    expect(await readFile(join(mount, "Notes.md"), "utf8")).toBe("keep");
    expect(await readFile(r.path, "utf8")).toBe("new");
  });
});
