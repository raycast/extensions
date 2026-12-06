import { mkdir, readdir, readFile, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { probeCapabilities } from "../../src/lib/convert/capabilities";
import type { Capabilities } from "../../src/lib/convert/types";
import { PRESET_RULES } from "../../src/lib/organize/rules";
import { DEFAULT_RULES } from "../../src/lib/rename/plan";
import { describeQuery, runAdvancedSearch, toSpotlightQuery } from "../../src/lib/search/query";
import { describeStep, newWorkflow, runWorkflow } from "../../src/lib/workflows/engine";
import type { Workflow, WorkflowStep } from "../../src/lib/workflows/types";
import { handlers, tempDir } from "../helpers";

let caps: Capabilities;
beforeAll(async () => {
  caps = await probeCapabilities([]);
});

const wf = (steps: WorkflowStep[]): Workflow => ({ ...newWorkflow("Steps"), steps });

describe("workflow steps", () => {
  it("formats data files with backups, writes trees and checksums, and organizes", { timeout: 60_000 }, async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.json"), '{"b":1,"a":[1,2]}');
    await writeFile(join(dir, "b.yaml"), "x:   1\n");
    await writeFile(join(dir, "notes.txt"), "keep");
    await mkdir(join(dir, "proj", "src"), { recursive: true });
    await writeFile(join(dir, "proj", "src", "i.ts"), "x");
    const backups = join(dir, ".backups");
    const r = await runWorkflow(
      [join(dir, "a.json"), join(dir, "b.yaml"), join(dir, "notes.txt"), join(dir, "proj")],
      wf([{ type: "formatData" }, { type: "tree" }, { type: "checksum" }]),
      { caps, handlers: handlers().handlers, quality: 80, rules: PRESET_RULES, backupRoot: backups },
    );
    expect(r.status).toBe("success");
    expect(await readFile(join(dir, "a.json"), "utf8")).toBe('{\n  "b": 1,\n  "a": [\n    1,\n    2\n  ]\n}\n');
    expect(await readFile(join(dir, "proj", "TREE.md"), "utf8")).toContain("i.ts");
    expect(await readdir(dir)).toContain("SHA256SUMS");
    expect(r.logs.map((l) => l.status)).toEqual(["done", "done", "done"]);

    const org = await runWorkflow([join(dir, "notes.txt")], wf([{ type: "organize", ruleId: "preset-by-type" }]), {
      caps,
      handlers: handlers().handlers,
      quality: 80,
      rules: PRESET_RULES,
    });
    expect(org.paths).toEqual([join(dir, "Documents", "notes.txt")]);
    await expect(
      runWorkflow([join(dir, "a.json")], wf([{ type: "formatData" }]), {
        caps,
        handlers: handlers().handlers,
        quality: 80,
        rules: PRESET_RULES,
      }),
    ).resolves.toMatchObject({ status: "failed" });
  });

  it("skips a failing step when told to, and stops when cancelled", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "x.txt"), "x");
    const skip = await runWorkflow(
      [join(dir, "x.txt")],
      wf([{ type: "organize", ruleId: "no-such-rule", onError: "skip" }, { type: "compress" }]),
      { caps, handlers: handlers().handlers, quality: 80, rules: PRESET_RULES },
    );
    expect(skip.logs.map((l) => l.status)).toEqual(["skipped", "done"]);
    const controller = new AbortController();
    controller.abort();
    const cancelled = await runWorkflow([join(dir, "x.txt")], wf([{ type: "compress" }]), {
      caps,
      handlers: handlers().handlers,
      quality: 80,
      rules: PRESET_RULES,
      signal: controller.signal,
    });
    expect(cancelled.status).toBe("cancelled");
  });

  it("describes rename steps in words", () => {
    expect(
      describeStep({
        type: "rename",
        rules: {
          ...DEFAULT_RULES,
          find: "IMG",
          template: "{date} {name}",
          caseMode: "lower",
          prefix: "a-",
          suffix: "-z",
        },
      }),
    ).toBe("Rename: replace “IMG”, name “{date} {name}”, lower, prefix “a-”, suffix “-z”");
    expect(describeStep({ type: "rename", rules: DEFAULT_RULES })).toBe("Rename");
  });
});

describe("advanced search details", () => {
  it("handles every condition kind when scanning", { timeout: 60_000 }, async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "Report.final.pdf"), "pdf-ish");
    await writeFile(join(dir, "data.csv"), "a,b\n1,2\n");
    await writeFile(join(dir, "big.bin"), Buffer.alloc(10_000));
    await mkdir(join(dir, "folder"));
    const old = new Date(Date.now() - 100 * 86_400_000);
    await utimes(join(dir, "data.csv"), old, old);
    const q = (conditions: Parameters<typeof runAdvancedSearch>[0]["conditions"], extra = {}) =>
      runAdvancedSearch({ folders: [dir], match: "all", conditions, ...extra }, { forceScan: true });
    const names = (r: { hits: { path: string }[] }) => r.hits.map((h) => h.path.split("/").pop()).sort();
    expect(names(await q([{ field: "name", op: "is", value: "data.csv" }]))).toEqual(["data.csv"]);
    expect(names(await q([{ field: "name", op: "ends", value: ".pdf" }]))).toEqual(["Report.final.pdf"]);
    expect(names(await q([{ field: "size", op: "lt", bytes: 100 }]))).toEqual(["Report.final.pdf", "data.csv"]);
    // macOS moves the creation date back when the modification date is set earlier, as for data.csv.
    expect(names(await q([{ field: "created", op: "within", days: 1 }]))).toEqual(["Report.final.pdf", "big.bin"]);
    expect(names(await q([{ field: "modified", op: "within", days: 30 }]))).toEqual(["Report.final.pdf", "big.bin"]);
    expect(names(await q([{ field: "path", op: "contains", value: "report" }]))).toEqual(["Report.final.pdf"]);
    expect(names(await q([{ field: "content", op: "contains", value: "1,2" }]))).toEqual(["data.csv"]);
    expect(names(await q([{ field: "kind", values: ["Spreadsheets"] }], { includeFolders: true }))).toEqual([
      "data.csv",
    ]);
    expect(names(await q([{ field: "name", op: "contains", value: "folder" }], { includeFolders: true }))).toEqual([
      "folder",
    ]);
    await expect(q([{ field: "name", op: "regex", value: "(" }])).rejects.toThrow(/valid pattern/);
    expect(
      describeQuery({
        folders: [dir],
        match: "any",
        conditions: [
          { field: "tag", value: "Red" },
          { field: "path", op: "excludes", value: "x" },
          { field: "checksum", value: "abcdef0123456789" },
          { field: "archive-entry", value: "a" },
          { field: "content", op: "regex", value: "x" },
          { field: "name", op: "ends", value: "z" },
        ],
      }),
    ).toBe(
      "tagged Red or path doesn't contain “x” or checksum abcdef012345… or archive contains “a” or contains pattern “x” or name ends with “z”",
    );
    expect(
      toSpotlightQuery({
        folders: [dir],
        match: "all",
        conditions: [
          { field: "name", op: "is", value: "a" },
          { field: "name", op: "starts", value: "b" },
          { field: "name", op: "ends", value: "c" },
          { field: "created", op: "older", days: 3 },
          { field: "content", op: "contains", value: "z" },
        ],
      }),
    ).toBe(
      'kMDItemFSName == "a"cd && kMDItemFSName == "b*"cd && kMDItemFSName == "*c"cd && kMDItemFSCreationDate < $time.today(-3) && kMDItemTextContent == "*z*"cd',
    );
  });
});

describe("selected folders in workflows", () => {
  it("use the files inside a folder when a filter step leaves the folder out, in runs and dry runs", async () => {
    const { dryRunWorkflow } = await import("../../src/lib/workflows/dryrun");
    const { skippedNote } = await import("../../src/lib/workflows/engine");
    const dir = await tempDir();
    const photos = join(dir, "Photos");
    await mkdir(join(photos, "nested"), { recursive: true });
    for (const n of ["b.png", "a.png", "notes.txt", ".hidden.png"]) await writeFile(join(photos, n), "x");
    await writeFile(join(photos, "nested", "deep.png"), "x");
    const steps: WorkflowStep[] = [{ type: "filter", filter: { kinds: ["Images"] } }];
    const run = await runWorkflow([photos], wf(steps), {
      caps,
      handlers: handlers().handlers,
      quality: 80,
      rules: PRESET_RULES,
    });
    expect(run.paths).toEqual([join(photos, "a.png"), join(photos, "b.png")]);
    expect(run.logs[0].notes).toEqual(["2 files from Photos", "1 left out"]);
    const dry = await dryRunWorkflow([photos], wf(steps), { caps, rules: PRESET_RULES, inputs: {}, reviewDir: dir });
    expect(dry[0].outputs).toEqual([join(photos, "a.png"), join(photos, "b.png")]);
    expect(dry[0].notes).toEqual(["2 files from Photos"]);
    // A folder that does match the filter is kept as it is.
    const folders = await runWorkflow([photos], wf([{ type: "filter", filter: { includeFolders: true } }]), {
      caps,
      handlers: handlers().handlers,
      quality: 80,
      rules: PRESET_RULES,
    });
    expect(folders.paths).toEqual([photos]);
    expect(
      skippedNote(
        new Map([
          ["png", 2],
          ["", 1],
          ["gif", 1],
        ]),
      ),
    ).toBe("4 skipped: this step doesn't take PNG, extensionless or GIF files");
  });

  it("explain skipped files in dry runs", async () => {
    const { dryRunWorkflow } = await import("../../src/lib/workflows/dryrun");
    const dir = await tempDir();
    await writeFile(join(dir, "a.png"), "x");
    const dry = await dryRunWorkflow([join(dir, "a.png")], wf([{ type: "convert", conversionId: "image:optimize" }]), {
      caps,
      rules: PRESET_RULES,
      inputs: {},
      reviewDir: dir,
    });
    expect(dry[0].notes).toEqual(["1 skipped: this step doesn't take PNG files"]);
  });
});
