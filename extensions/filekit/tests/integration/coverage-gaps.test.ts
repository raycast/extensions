import { lstat, mkdir, readdir, readFile, readlink, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listZip } from "../../src/lib/archive/zip";
import { probeCapabilities } from "../../src/lib/convert/capabilities";
import { copyIntoExclusive, createFile, createFolder } from "../../src/lib/filesystem/create";
import {
  assertNotIntoItself,
  copyInto,
  publishTemp,
  renameNoReplace,
  type TransferDeps,
} from "../../src/lib/filesystem/transfer";
import { PRESET_RULES } from "../../src/lib/organize/rules";
import { DEFAULT_RULES } from "../../src/lib/rename/plan";
import { relocateAll } from "../../src/lib/rename/relocate";
import { runFile } from "../../src/lib/shell/run";
import { decodeDocument } from "../../src/lib/storage/versioned";
import { checkWorkflow } from "../../src/lib/workflows/check";
import { dryRunWorkflow } from "../../src/lib/workflows/dryrun";
import { newWorkflow } from "../../src/lib/workflows/engine";
import { runsSpec } from "../../src/lib/workflows/history";
import { exampleWorkflows } from "../../src/lib/workflows/presets";
import { isDestructive, isRelocatingStep, type WorkflowStep } from "../../src/lib/workflows/types";
import { defaultInputValues, referencedInputs } from "../../src/lib/workflows/variables";
import { handlers, tempDir } from "../helpers";

const exdev: TransferDeps = {
  rename: async () => {
    throw Object.assign(new Error("cross-device"), { code: "EXDEV" });
  },
};
const eacces: TransferDeps = {
  rename: async () => {
    throw Object.assign(new Error("denied"), { code: "EACCES" });
  },
};

describe("transfer edge cases", () => {
  it("removes its placeholder when a rename fails for another reason", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a"), "a");
    await expect(renameNoReplace(join(dir, "a"), join(dir, "b"), eacces)).rejects.toMatchObject({ code: "EACCES" });
    expect(await readdir(dir)).toEqual(["a"]);
  });

  it("moves a file and a symlink across volumes, verifying the copy", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "f.txt"), "content");
    await symlink("f.txt", join(dir, "link"));
    expect(await renameNoReplace(join(dir, "f.txt"), join(dir, "g.txt"), exdev)).toBe("copied");
    expect(await readFile(join(dir, "g.txt"), "utf8")).toBe("content");
    expect(await renameNoReplace(join(dir, "link"), join(dir, "link2"), exdev)).toBe("copied");
    expect(await readlink(join(dir, "link2"))).toBe("f.txt");
    expect((await readdir(dir)).sort()).toEqual(["g.txt", "link2"]);
  });

  it("copies symlinks verbatim and refuses copying into itself through realpath", async () => {
    const dir = await tempDir();
    await symlink("/etc/hosts", join(dir, "l"));
    await mkdir(join(dir, "out"));
    const r = await copyInto(join(dir, "l"), join(dir, "out"), handlers().handlers);
    expect(await readlink(r.path)).toBe("/etc/hosts");
    await expect(assertNotIntoItself(join(dir, "out"), join(dir, "out"))).rejects.toMatchObject({
      code: "invalid-destination",
    });
    await assertNotIntoItself(join(dir, "missing"), join(dir, "elsewhere"));
  });

  it("cleans up the temp file when publishing fails", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, ".tmp"), "x");
    await expect(publishTemp(join(dir, ".tmp"), join(dir, "nope"), "x.zip", handlers().handlers)).rejects.toBeDefined();
    expect(await readdir(dir)).toEqual([]);
  });

  it("reports relocations that can't stage", async () => {
    const dir = await tempDir();
    const r = await relocateAll([{ from: join(dir, "missing"), to: join(dir, "x") }]);
    expect(r.failed.length).toBe(1);
  });
});

describe("create edge cases", () => {
  it("asks: skip and replace decisions", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "old");
    const t = handlers({ policy: "ask", ask: async () => "skip" });
    expect((await createFile({ dir, name: "a.txt" }, t.handlers)).status).toBe("skipped");
    const r = handlers({ policy: "ask", ask: async () => "replace" });
    expect((await createFile({ dir, name: "a.txt", content: "new" }, r.handlers)).status).toBe("created");
    expect(await readFile(join(dir, "a.txt"), "utf8")).toBe("new");
  });

  it("gives up after the attempt limit", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a"), "");
    await writeFile(join(dir, "a 2"), "");
    await expect(createFile({ dir, name: "a" }, handlers({ maxAttempts: 2 }).handlers)).rejects.toMatchObject({
      code: "name-exhausted",
    });
  });

  it("ask without a handler keeps both; folder copies clean up on failure", async () => {
    const dir = await tempDir();
    await createFolder(dir, "f", handlers().handlers);
    expect((await createFolder(dir, "f", handlers({ policy: "ask" }).handlers)).path).toBe(join(dir, "f 2"));
    await expect(copyIntoExclusive(join(dir, "missing"), true, dir, "copy", handlers().handlers)).rejects.toBeDefined();
    expect((await readdir(dir)).sort()).toEqual(["f", "f 2"]);
  });
});

describe("zip formats", () => {
  it("reads zip64 archives and refuses damaged directories", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "hello");
    await runFile("/usr/bin/zip", ["-q", "-fz", join(dir, "big.zip"), "a.txt"], { cwd: dir });
    expect((await listZip(join(dir, "big.zip"))).map((e) => [e.name, e.size])).toEqual([["a.txt", 5]]);
    const buf = await readFile(join(dir, "big.zip"));
    const cd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    buf.writeUInt32LE(0, cd);
    await writeFile(join(dir, "broken.zip"), buf);
    await expect(listZip(join(dir, "broken.zip"))).rejects.toThrow(/damaged/);
  });
});

describe("workflow helpers", () => {
  it("dry-runs every step type", async () => {
    const caps = await probeCapabilities([]);
    const dir = await tempDir();
    await mkdir(join(dir, "out"));
    await writeFile(join(dir, "out/a.json"), "{}");
    await writeFile(join(dir, "a.json"), "{}");
    await mkdir(join(dir, "proj"));
    const steps: WorkflowStep[] = [
      { type: "copy", destination: join(dir, "out") },
      { type: "formatData" },
      { type: "checksum" },
      { type: "tree" },
      { type: "copyPaths", format: "path" },
      { type: "organize", ruleId: "preset-by-type" },
      { type: "organize", ruleId: "missing" },
      { type: "convert", conversionId: "image:png" },
      { type: "rename", rules: { ...DEFAULT_RULES, prefix: "{input.p}-" }, when: { extensions: ["json"] } },
      { type: "compress", name: "{input.p}" },
      { type: "review" },
      { type: "move", destination: join(dir, "out") },
    ];
    const r = await dryRunWorkflow(
      [join(dir, "a.json"), join(dir, "proj")],
      { ...newWorkflow("x"), steps },
      { caps, rules: PRESET_RULES, inputs: { p: "pkg" }, reviewDir: join(dir, "Review") },
    );
    expect(r[0].outputs.map((p) => p.slice(dir.length + 1))).toEqual(["out/a 2.json", "out/proj"]);
    expect(r[5].outputs[0]).toMatch(/Code\/a 2\.json$/);
    expect(r[6].notes).toEqual(["The rule no longer exists"]);
    expect(r[7].notes).toEqual(["2 skipped: this step doesn't take JSON or extensionless files"]);
    expect(r[9].outputs[0]).toMatch(/pkg\.zip$/);
    expect(r[10].outputs[0]).toBe(join(dir, "Review/pkg.zip"));
    expect(await readdir(join(dir, "out"))).toEqual(["a.json"]);
  });

  it("checks destinations and trash order, and knows step kinds", async () => {
    const issues = await checkWorkflow(
      { ...newWorkflow("x"), steps: [{ type: "move", destination: "/nonexistent-filekit/a/b" }, { type: "trash" }] },
      [],
    );
    expect(issues.map((i) => i.message)).toEqual([
      "Step 1: /nonexistent-filekit/a/b doesn't exist yet; it will be created",
      "Step 2 moves files to the Trash. FileKit's Undo can't restore those",
      "Step 2 trashes files an earlier step already moved",
    ]);
    expect(isDestructive({ type: "trash" })).toBe(true);
    expect(isRelocatingStep({ type: "review" })).toBe(true);
    expect(referencedInputs("{input.a}/{input.b}")).toEqual(["a", "b"]);
    expect(defaultInputValues([{ key: "a", label: "A", defaultValue: "1" }])).toEqual({ a: "1" });
    expect(exampleWorkflows().length).toBe(2);
  });

  it("validates stored runs field by field", () => {
    const raw = JSON.stringify({
      version: 1,
      data: [
        {
          id: "r",
          workflowId: "w",
          workflowName: "W",
          startedAt: 1,
          finishedAt: 2,
          status: "bogus",
          steps: [],
          operationIds: [],
        },
        {
          id: "s",
          workflowId: "w",
          workflowName: "W",
          startedAt: 1,
          finishedAt: 2,
          status: "partial",
          steps: [{ label: "x", status: "weird", notes: ["n"], error: "e" }, 3],
          operationIds: ["a", 2],
          notes: "x",
        },
      ],
    });
    const runs = decodeDocument(raw, runsSpec);
    expect(runs.length).toBe(1);
    expect(runs[0].steps).toEqual([
      { index: 0, label: "x", status: "not-run", inputs: 0, outputs: 0, durationMs: 0, notes: ["n"], error: "e" },
    ]);
    expect(runs[0].operationIds).toEqual(["a"]);
  });
});

describe("lstat sanity", () => {
  it("symlink loops are reported as links", async () => {
    const dir = await tempDir();
    await symlink(join(dir, "x"), join(dir, "x"));
    expect((await lstat(join(dir, "x"))).isSymbolicLink()).toBe(true);
  });
});
