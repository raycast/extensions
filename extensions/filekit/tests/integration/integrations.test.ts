import { execFile } from "node:child_process";
import { chmod, mkdir, readFile, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { raycastStorage } from "../../src/lib/storage/kv";
import { decodeDocument } from "../../src/lib/storage/versioned";
import {
  automationsSpec,
  blockedReason,
  describeAutomation,
  isDue,
  newFiles,
  snapshotFolder,
} from "../../src/lib/workflows/automation";
import { createWorkflowStore, newWorkflow } from "../../src/lib/workflows/engine";
import { linkWithContext, parseLaunchContext, workflowScript } from "../../src/lib/workflows/links";
import compareDirectories from "../../src/tools/compare-directories";
import inspectDirectory from "../../src/tools/inspect-directory";
import previewBatchRename from "../../src/tools/preview-batch-rename";
import previewOrganization from "../../src/tools/preview-organization";
import runWorkflowTool, { confirmation } from "../../src/tools/run-workflow";
import searchFiles from "../../src/tools/search-files";
import validateWorkflow from "../../src/tools/validate-workflow";
import { tempDir } from "../helpers";

const run = promisify(execFile);
const ID = "workflow-00000000-0000-0000-0000-000000000000";

describe("automations", () => {
  const wf = { ...newWorkflow("Zip"), steps: [{ type: "compress" as const }] };
  const auto = {
    workflowId: wf.id,
    kind: "schedule" as const,
    folder: "/x",
    everyMinutes: 60,
    enabled: true,
    approved: false,
  };

  it("knows when to run and when not to", () => {
    expect(blockedReason(auto, wf)).toBeUndefined();
    expect(blockedReason(auto, undefined)).toMatch(/deleted/);
    expect(blockedReason({ ...auto, enabled: false }, wf)).toBe("Paused");
    expect(blockedReason(auto, { ...wf, steps: [{ type: "trash" }] })).toMatch(/approved/);
    expect(blockedReason({ ...auto, approved: true }, { ...wf, steps: [{ type: "trash" }] })).toBeUndefined();
    expect(blockedReason(auto, { ...wf, inputs: [{ key: "x", label: "Size", defaultValue: "" }] })).toMatch(/inputs/);
    expect(isDue(auto, undefined, 1000)).toBe(true);
    expect(isDue(auto, { lastRun: 0 }, 59 * 60_000)).toBe(false);
    expect(isDue(auto, { lastRun: 0 }, 60 * 60_000)).toBe(true);
    expect(isDue({ ...auto, kind: "watch" }, { lastRun: Date.now() }, Date.now())).toBe(true);
    expect(describeAutomation(auto)).toBe("Every 1 h on x");
    expect(describeAutomation({ ...auto, kind: "watch", folder: "/Users/me/Downloads" })).toBe(
      "New files in Downloads",
    );
    expect(
      decodeDocument(
        JSON.stringify({
          version: 1,
          data: [
            { ...auto, everyMinutes: 1 },
            { workflowId: "w", folder: "relative" },
          ],
        }),
        automationsSpec,
      ),
    ).toEqual([{ ...auto, everyMinutes: 60 }]);
  });

  it("picks up only new, settled files after the first check", async () => {
    const dir = await tempDir();
    const old = new Date(Date.now() - 3_600_000);
    await writeFile(join(dir, "existing.pdf"), "x");
    await utimes(join(dir, "existing.pdf"), old, old);
    await writeFile(join(dir, ".hidden"), "x");
    await writeFile(join(dir, "movie.mp4.crdownload"), "x");
    await mkdir(join(dir, "sub"));
    const first = await snapshotFolder(dir);
    expect(Object.keys(first)).toEqual(["existing.pdf"]);
    expect(newFiles(first, undefined, Date.now())).toEqual({ names: [], nextSeen: first });

    await writeFile(join(dir, "new.pdf"), "y");
    await utimes(join(dir, "new.pdf"), old, old);
    await writeFile(join(dir, "fresh.pdf"), "z");
    const now = Date.now();
    const second = newFiles(await snapshotFolder(dir), first, now);
    expect(second.names).toEqual(["new.pdf"]);
    expect(Object.keys(second.nextSeen).sort()).toEqual(["existing.pdf", "new.pdf"]);
    const third = newFiles(await snapshotFolder(dir), second.nextSeen, now + 60_000);
    expect(third.names).toEqual(["fresh.pdf"]);
  });
});

describe("deep links and scripts", () => {
  it("accepts only safe launch context", () => {
    expect(
      parseLaunchContext({
        workflowId: ID,
        inputs: { size: 1600, "bad key": "x" },
        paths: ["/a/b.png", "rel.png", "/a/../etc"],
      }),
    ).toEqual({
      workflowId: ID,
      inputs: { size: "1600" },
      paths: ["/a/b.png"],
    });
    expect(parseLaunchContext({ workflowId: "nope" })).toBeUndefined();
    expect(parseLaunchContext(undefined)).toBeUndefined();
    expect(linkWithContext("raycast://x/run?launchType=userInitiated", { workflowId: ID })).toBe(
      `raycast://x/run?launchType=userInitiated&context=${encodeURIComponent(JSON.stringify({ workflowId: ID }))}`,
    );
  });

  it("writes a script that passes files to the workflow", async () => {
    const dir = await tempDir();
    const script = join(dir, "w.command");
    await writeFile(
      script,
      workflowScript("It's mine", ID, "raycast://extensions/me/filekit/run-workflow", { size: "800" }),
    );
    await chmod(script, 0o755);
    const { stdout } = await run(script, ["a b.png", "/tmp/c.jpg"], {
      cwd: dir,
      env: { ...process.env, FILEKIT_PRINT: "1" },
    });
    const url = new URL(stdout.trim());
    const ctx = parseLaunchContext(JSON.parse(url.searchParams.get("context") ?? "{}"));
    expect(ctx).toEqual({
      workflowId: ID,
      inputs: { size: "800" },
      paths: [join(await realDir(dir), "a b.png"), "/tmp/c.jpg"],
    });
    const none = await run(script, [], { cwd: dir, env: { ...process.env, FILEKIT_PRINT: "1" } });
    expect(JSON.parse(new URL(none.stdout.trim()).searchParams.get("context") ?? "{}")).toEqual({
      workflowId: ID,
      inputs: { size: "800" },
    });
    expect(await readFile(script, "utf8")).toContain("# FileKit workflow: It's mine");
  });
});

async function realDir(dir: string) {
  const { realpath } = await import("node:fs/promises");
  return realpath(dir);
}

describe("Raycast AI tools", () => {
  it("inspect, search, compare and preview without changing anything", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "Report Q1.pdf"), "x".repeat(3000));
    await writeFile(join(dir, "notes.txt"), "total due 42");
    await writeFile(join(dir, "IMG 1.jpg"), "jpg");
    const backup = join(dir, "..", `${dir.split("/").pop()}-backup`);
    const info = await inspectDirectory({ folder: dir });
    expect(info).toMatchObject({ folder: dir, files: 3 });
    expect(info.kinds.map((k) => k.kind)).toContain("PDFs");
    const found = await searchFiles({ folder: dir, extensions: "pdf" });
    expect(found.files.map((f) => f.path)).toEqual([join(dir, "Report Q1.pdf")]);
    expect((await searchFiles({ folder: dir, contains: "total due" })).files[0].path).toBe(join(dir, "notes.txt"));
    expect((await searchFiles({ folder: dir })).matches).toBe(3);
    await mkdir(backup);
    const diff = await compareDirectories({ source: dir, destination: backup });
    expect(diff.counts.new).toBe(3);
    const org = await previewOrganization({ folder: dir, by: "type" });
    expect(org.moves.map((m) => m.to).sort()).toEqual([
      "Documents/notes.txt",
      "Images/IMG 1.jpg",
      "PDFs/Report Q1.pdf",
    ]);
    const ren = await previewBatchRename({ folder: dir, find: " ", replace: "-", caseMode: "lower" });
    expect(ren.renames).toEqual(expect.arrayContaining([{ from: "Report Q1.pdf", to: "report-q1.pdf" }]));
    await expect(inspectDirectory({ folder: "/etc" })).rejects.toThrow(/home folder/);
  });

  it("lists workflows, confirms, and runs one undoably", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "a.txt"), "a");
    await writeFile(join(dir, "b.txt"), "b");
    const zip = { ...newWorkflow("Zip Them"), steps: [{ type: "compress" as const }] };
    const trashy = { ...newWorkflow("Wipe"), steps: [{ type: "trash" as const }] };
    await createWorkflowStore(raycastStorage).write([zip, trashy]);
    const listed = await validateWorkflow({});
    expect(listed.map((w) => w.name)).toEqual(["Zip Them", "Wipe"]);
    expect(listed[0].steps).toEqual(["Compress to Zip"]);
    const confirm = await confirmation({ workflow: "zip", folder: dir });
    expect(confirm?.message).toMatch(/Run “Zip Them” on 2 items/);
    await expect(runWorkflowTool({ workflow: "wipe", folder: dir })).rejects.toThrow(/Trash/);
    await expect(runWorkflowTool({ workflow: "missing", folder: dir })).rejects.toThrow(/No workflow/);
    const r = await runWorkflowTool({ workflow: "Zip Them", folder: dir });
    expect(r).toMatchObject({ status: "success", files: 2 });
    expect(r.outputs?.[0]).toMatch(/\.zip$/);
  });
});
