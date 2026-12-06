import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { probeCapabilities } from "../../src/lib/convert/capabilities";
import type { Capabilities } from "../../src/lib/convert/types";
import { createJournal } from "../../src/lib/operations/journal";
import { undoOperation } from "../../src/lib/operations/undo";
import { PRESET_RULES } from "../../src/lib/organize/rules";
import { DEFAULT_RULES } from "../../src/lib/rename/plan";
import { createMemoryStore, decodeDocument } from "../../src/lib/storage/versioned";
import { checkWorkflow } from "../../src/lib/workflows/check";
import { dryRunWorkflow } from "../../src/lib/workflows/dryrun";
import {
  newWorkflow,
  runWorkflow,
  type StepRecord,
  validateWorkflow,
  workflowsSpec,
} from "../../src/lib/workflows/engine";
import { runReport } from "../../src/lib/workflows/history";
import { exportWorkflow, importWorkflow } from "../../src/lib/workflows/io";
import { workflowPresets } from "../../src/lib/workflows/presets";
import type { Workflow, WorkflowStep } from "../../src/lib/workflows/types";
import { expandVariables } from "../../src/lib/workflows/variables";
import { fakeTrash, handlers, tempDir } from "../helpers";

let caps: Capabilities;
beforeAll(async () => {
  caps = await probeCapabilities([]);
});

const wf = (steps: WorkflowStep[], extra: Partial<Workflow> = {}): Workflow => ({
  ...newWorkflow("Test"),
  steps,
  ...extra,
});
const ctx = (extra = {}) => ({ caps, handlers: handlers().handlers, quality: 80, rules: PRESET_RULES, ...extra });
const ls = async (d: string) => (await readdir(d, { recursive: true })).sort();

describe("workflow v2 engine", () => {
  it("migrates version 1 workflows", () => {
    const v1 = {
      version: 1,
      data: [{ id: newWorkflow("x").id, name: "Old", steps: [{ type: "compress" }], removeIntermediates: true }],
    };
    const migrated = decodeDocument(JSON.stringify(v1), workflowsSpec);
    expect(migrated[0]).toMatchObject({ name: "Old", inputs: [], steps: [{ type: "compress" }] });
  });

  it("filters, applies conditions per step, and passes other files through", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "a");
    await writeFile(join(dir, "b.md"), "b");
    await writeFile(join(dir, "c.json"), "{}");
    const result = await runWorkflow(
      [join(dir, "a.txt"), join(dir, "b.md"), join(dir, "c.json")],
      wf([
        { type: "filter", filter: { extensions: ["txt", "md"] } },
        { type: "rename", rules: { ...DEFAULT_RULES, prefix: "x-" }, when: { extensions: ["md"] } },
      ]),
      ctx(),
    );
    expect(result.status).toBe("success");
    expect(result.paths.map((p) => p.slice(dir.length + 1)).sort()).toEqual(["a.txt", "x-b.md"]);
    expect(result.logs.map((l) => [l.status, l.inputs, l.outputs])).toEqual([
      ["done", 3, 2],
      ["done", 2, 2],
    ]);
  });

  it("stops on an error by default and reports which step failed", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "a");
    const result = await runWorkflow(
      [join(dir, "a.txt")],
      wf([{ type: "organize", ruleId: "missing" }, { type: "compress" }]),
      ctx(),
    );
    expect(result.status).toBe("failed");
    expect(result.failedStep).toBe(0);
    expect(result.logs[0].error).toMatch(/no longer exists/);
    expect(result.logs[1].status).toBe("not-run");
    expect(await ls(dir)).toEqual(["a.txt"]);
  });

  it("skips a failing step when told to and keeps going", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "a");
    const result = await runWorkflow(
      [join(dir, "a.txt")],
      wf(
        [
          { type: "organize", ruleId: "missing", onError: "skip" },
          { type: "compress", name: "{input.n}-{year}" },
        ],
        { inputs: [{ key: "n", label: "N", defaultValue: "pack" }] },
      ),
      ctx({ inputs: { n: "pack" } }),
    );
    expect(result.status).toBe("partial");
    expect(result.paths[0]).toMatch(/pack-\d{4}\.zip$/);
  });

  it("organizes, writes checksums and trees, copies paths, and can be rolled back", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "proj"));
    await writeFile(join(dir, "proj/a.png"), "png");
    await writeFile(join(dir, "proj/b.pdf"), "pdf");
    let copied = "";
    const journal = createJournal(createMemoryStore(), { enabled: true, maxEntries: 50 });
    const ids: string[] = [];
    const result = await runWorkflow(
      [join(dir, "proj/a.png"), join(dir, "proj/b.pdf")],
      wf([{ type: "organize", ruleId: "preset-by-type" }, { type: "checksum" }, { type: "copyPaths", format: "name" }]),
      ctx({
        copyText: async (t: string) => {
          copied = t;
        },
        onRecords: async (recs: StepRecord[]) => {
          for (const r of recs) {
            const op = await journal.record({
              type: r.type,
              label: r.label,
              items: r.items,
              createdFolders: r.createdFolders,
            });
            if (op) ids.push(op.id);
          }
        },
      }),
    );
    expect(result.status).toBe("success");
    expect(await ls(join(dir, "proj"))).toEqual(["Images", "Images/a.png", "PDFs", "PDFs/b.pdf", "SHA256SUMS"]);
    expect(copied).toBe("a.png\nb.pdf");
    // Roll back: undo this run's operations in reverse.
    for (const id of [...ids].reverse()) {
      const op = await journal.get(id);
      await undoOperation(op!, fakeTrash().trash);
    }
    expect(await ls(join(dir, "proj"))).toEqual(["a.png", "b.pdf"]);
  });

  it("formats data files in place with undoable backups", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "c.json"), '{"a":1}');
    const result = await runWorkflow(
      [join(dir, "c.json")],
      wf([{ type: "formatData" }]),
      ctx({ backupRoot: join(dir, ".bk") }),
    );
    expect(await readFile(join(dir, "c.json"), "utf8")).toBe('{\n  "a": 1\n}\n');
    expect(result.records[0].type).toBe("edit");
    expect(result.records[0].items[0].backupPath).toBeDefined();
  });

  it("sends files to review and trash through the context", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "a");
    await writeFile(join(dir, "b.log"), "b");
    const trashed: string[] = [];
    const result = await runWorkflow(
      [join(dir, "a.txt"), join(dir, "b.log")],
      wf([{ type: "trash", when: { extensions: ["log"] } }, { type: "review" }]),
      ctx({
        reviewDir: () => join(dir, "Review"),
        trash: async (p: string[]) => {
          trashed.push(...p);
        },
      }),
    );
    expect(trashed).toEqual([join(dir, "b.log")]);
    expect(result.paths).toEqual([join(dir, "Review/a.txt")]);
  });

  it("converts in parallel", async () => {
    const dir = await tempDir();
    for (const n of ["a", "b", "c"]) await writeFile(join(dir, `${n}.yml`), `${n}: 1\n`);
    const result = await runWorkflow(
      ["a", "b", "c"].map((n) => join(dir, `${n}.yml`)),
      wf([{ type: "convert", conversionId: "data:json", parallel: true }]),
      ctx(),
    );
    expect(result.paths.map((p) => p.slice(dir.length + 1))).toEqual(["a.json", "b.json", "c.json"]);
  });
});

describe("dry run, checks, presets and sharing", () => {
  it("simulates every step without touching files", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "Screenshot 1.png"), "x".repeat(10));
    await writeFile(join(dir, "notes.txt"), "n");
    const before = await ls(dir);
    const steps = await dryRunWorkflow(
      [join(dir, "Screenshot 1.png"), join(dir, "notes.txt")],
      wf([
        { type: "filter", filter: { kinds: ["Images"] } },
        { type: "convert", conversionId: "image:jpg" },
        { type: "rename", rules: { ...DEFAULT_RULES, template: "shot-{n}" } },
        { type: "move", destination: join(dir, "out") },
        { type: "trash" },
      ]),
      { caps, rules: PRESET_RULES, inputs: {}, reviewDir: join(dir, "Review") },
    );
    expect(steps.map((s) => [s.inputs, s.outputs.map((p) => p.slice(dir.length + 1))])).toEqual([
      [2, ["Screenshot 1.png"]],
      [1, ["Screenshot 1.jpg"]],
      [1, ["shot-1.jpg"]],
      [1, ["out/shot-1.jpg"]],
      [1, []],
    ]);
    expect(steps[4].destructive).toBe(true);
    expect(await ls(dir)).toEqual(before);
  });

  it("flags problems before running", async () => {
    const issues = await checkWorkflow(
      wf([
        { type: "rename", rules: { ...DEFAULT_RULES, prefix: "{input.client}-" } },
        { type: "organize", ruleId: "gone" },
        { type: "trash" },
        { type: "filter", filter: {} },
      ]),
      PRESET_RULES,
    );
    expect(issues.map((i) => i.level)).toEqual(["error", "error", "warning", "warning"]);
    expect((await checkWorkflow(wf([]), [])).map((i) => i.message)).toEqual(["Add at least one step"]);
  });

  it("ships valid presets and shares workflows as files", () => {
    for (const { workflow } of workflowPresets()) {
      expect(validateWorkflow(JSON.parse(JSON.stringify(workflow))), workflow.name).toBeDefined();
    }
    const original = workflowPresets()[0].workflow;
    const copy = importWorkflow(exportWorkflow(original));
    expect(copy.id).not.toBe(original.id);
    expect(copy.steps).toEqual(original.steps);
    expect(() =>
      importWorkflow('{"kind":"workflow","workflow":{"name":"x","steps":[{"type":"shell","cmd":"rm"}]}}'),
    ).toThrow(/invalid steps/);
  });

  it("expands variables and renders run reports", () => {
    const now = new Date(2026, 11, 2, 9, 5);
    expect(expandVariables("~/Backups/{input.p} {date} {time} {unknown}", { p: "kit" }, now)).toBe(
      "~/Backups/kit 2026-12-02 09.05 {unknown}",
    );
    const report = runReport({
      id: "run-1",
      workflowId: "w",
      workflowName: "W",
      startedAt: 0,
      finishedAt: 1500,
      status: "failed",
      inputCount: 2,
      outputCount: 0,
      steps: [
        {
          index: 0,
          label: "Compress | zip",
          status: "failed",
          inputs: 2,
          outputs: 0,
          durationMs: 1500,
          notes: [],
          error: "boom",
        },
      ],
      operationIds: [],
      notes: [],
    });
    expect(report).toContain("| ✗ | Compress \\| zip | 2 | 0 | 1.5 s | **boom** |");
  });
});

describe("background runner check", () => {
  it("knows whether Raycast has run automations recently", async () => {
    const { backgroundRunsActive, noteBackgroundRun } = await import("../../src/lib/workflows/automation");
    const storage = createMemoryStore();
    const now = 1_700_000_000_000;
    expect(await backgroundRunsActive(storage, now)).toBe(false);
    await noteBackgroundRun(storage, now);
    expect(await backgroundRunsActive(storage, now + 10 * 60_000)).toBe(true);
    expect(await backgroundRunsActive(storage, now + 30 * 60_000)).toBe(false);
    await storage.setItem("automations-heartbeat", "junk");
    expect(await backgroundRunsActive(storage, now)).toBe(false);
  });
});
