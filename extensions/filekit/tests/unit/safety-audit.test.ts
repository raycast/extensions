import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * FileKit's "no silent overwrites" rule depends on every write going through a reviewed place.
 * This audit fails when a raw filesystem write appears anywhere new. If you add one, review it,
 * then add it here with a reason.
 */
const ALLOWED: Record<string, string> = {
  "src/lib/filesystem/create.ts": "exclusive create (wx / COPYFILE_EXCL), cleanup of its own reservation",
  "src/lib/filesystem/transfer.ts": "no-replace rename onto a placeholder; verified cross-volume copies",
  "src/lib/archive/archive.ts": "temp archives, hidden staging folders, escaping symlinks inside staging",
  "src/lib/convert/data.ts": "writes conversion output to a fresh temp path with wx",
  "src/lib/convert/document.ts": "writes conversion output and a sidecar to fresh temp paths with wx",
  "src/lib/convert/pdf-document.ts":
    "writes an offline copy of HTML or Markdown to a fresh temp path with wx, removed afterwards",
  "src/lib/convert/registry.ts": "removes a failed conversion's temp output",
  "src/lib/dev/replace.ts": "temp file with wx, backup moves, pruning old backups",
  "src/lib/dev/snapshot.ts": "writes inside its own new staging folder",
  "src/lib/operations/undo.ts": "removes .DS_Store and empty folders an operation created",
  "src/lib/scaffold/engine.ts": "writes new files with wx inside a project folder it just created",
  "src/lib/workflows/engine.ts": "removes in-between files it made, only when unchanged",
  "src/lib/macos/metadata.ts":
    "symlink via exclusive create, utimes for Change Dates, chmod for permissions (undoable)",
  "src/lib/sync/execute.ts":
    "copies to its own temp paths (COPYFILE_EXCL), keeps mtimes with utimes, places them with no-replace renames; old versions are moved aside, never deleted",
  "src/lib/security/vault.ts":
    "clones into its own private temp staging folder, copies out of a mounted image into a new folder, removes its own temp folders",
};

const RAW = /\b(writeFile|rename|rm|unlink|rmdir|copyFile|cp|symlink|utimes|chmod|appendFile|truncate)\(/;
const FORBIDDEN =
  /\b(execSync|spawnSync|writeFileSync|renameSync|rmSync|unlinkSync|copyFileSync)\b|shell:\s*true|child_process["']\)\.exec\b|\bexec\(\s*["'`]/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

const root = join(__dirname, "../..");
const sources = files(join(root, "src")).map((f) => ({ file: relative(root, f), text: readFileSync(f, "utf8") }));

describe("safety audit", () => {
  it("only reviewed modules write to the filesystem directly", () => {
    const offenders = sources.filter((s) => RAW.test(s.text) && !(s.file in ALLOWED)).map((s) => s.file);
    expect(offenders).toEqual([]);
  });

  it("never runs a shell or blocks on synchronous writes", () => {
    expect(sources.filter((s) => FORBIDDEN.test(s.text)).map((s) => s.file)).toEqual([]);
  });

  it("every writeFile creates exclusively or writes into a folder FileKit just made", () => {
    const loose = sources.flatMap((s) =>
      [...s.text.matchAll(/(?<!handle\.)\bwriteFile\(([^;]*?)\);/gs)]
        .filter((m) => !m[1].includes('flag: "wx"') && s.file !== "src/lib/dev/snapshot.ts")
        .map(() => s.file),
    );
    expect(loose).toEqual([]);
  });

  it("every subprocess goes through runFile or spawnFile with an absolute path", () => {
    const direct = sources
      .filter((s) => /\b(execFile|spawn)\(/.test(s.text) && s.file !== "src/lib/shell/run.ts")
      .map((s) => s.file);
    expect(direct).toEqual([]);
  });
});
