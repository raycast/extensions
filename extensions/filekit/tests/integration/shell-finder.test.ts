import { chmod, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { defaultFolderFromPref, describeTarget, expandHome, resolveTargetFolder } from "../../src/lib/finder/context";
import { runFile } from "../../src/lib/shell/run";
import { parseExtraPaths, which } from "../../src/lib/shell/which";
import { tempDir } from "../helpers";

describe("which", () => {
  it("finds an executable in an injected path and ignores non-executables", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "mytool"), "#!/bin/sh\necho hi\n");
    await writeFile(join(dir, "notexec"), "x");
    await chmod(join(dir, "mytool"), 0o755);
    expect(await which("mytool", [dir])).toBe(join(dir, "mytool"));
    expect(await which("notexec", [dir])).toBeUndefined();
    expect(await which("../mytool", [dir])).toBeUndefined();
    expect(await which("ls")).toMatch(/^\/bin\/ls$|^\/usr\/bin\/ls$/);
  });

  it("parses extra paths, keeping only absolute ones", () => {
    expect(parseExtraPaths("/a:relative: /b ")).toEqual(["/a", "/b"]);
  });
});

describe("runFile", () => {
  it("passes arguments literally, without a shell", async () => {
    const { stdout } = await runFile("/bin/echo", ["a; echo injected", "$(whoami)"]);
    expect(stdout).toBe("a; echo injected $(whoami)\n");
  });

  it("times out", async () => {
    await expect(runFile("/bin/sleep", ["5"], { timeoutMs: 100 })).rejects.toMatchObject({ code: "timeout" });
  });

  it("aborts", async () => {
    const controller = new AbortController();
    const pending = runFile("/bin/sleep", ["5"], { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "aborted" });
  });

  it("refuses relative executables", async () => {
    await expect(runFile("echo", [])).rejects.toThrow(/absolute/);
  });
});

describe("resolveTargetFolder", () => {
  it("uses the Finder window and strips the trailing slash", async () => {
    const dir = await tempDir();
    const target = await resolveTargetFolder({ defaultFolder: "/nope", queryFinder: async () => `${dir}/` });
    expect(target).toEqual({ kind: "finder", path: dir });
  });

  it("falls back only when no window is open or the view is special", async () => {
    const dir = await tempDir();
    expect(await resolveTargetFolder({ defaultFolder: dir, queryFinder: async () => "" })).toEqual({
      kind: "fallback",
      path: dir,
      reason: "no-window",
    });
    expect((await resolveTargetFolder({ defaultFolder: dir, queryFinder: async () => "::special::" })).kind).toBe(
      "fallback",
    );
  });

  it("reports denied automation instead of falling back", async () => {
    const dir = await tempDir();
    await expect(
      resolveTargetFolder({
        defaultFolder: dir,
        queryFinder: async () => {
          throw new Error("execution error: Not authorized to send Apple events to Finder. (-1743)");
        },
      }),
    ).rejects.toMatchObject({ code: "finder-permission-denied" });
  });

  it("reports a Finder folder that no longer exists", async () => {
    const dir = await tempDir();
    await expect(
      resolveTargetFolder({ defaultFolder: dir, queryFinder: async () => join(dir, "gone/") }),
    ).rejects.toMatchObject({
      code: "folder-missing",
    });
  });

  it("reports a disconnected volume", async () => {
    const dir = await tempDir();
    await expect(
      resolveTargetFolder({ defaultFolder: dir, queryFinder: async () => "/Volumes/FileKitNoSuchDisk/Projects/" }),
    ).rejects.toMatchObject({ code: "volume-unavailable" });
  });

  it.skipIf(process.getuid?.() === 0)("reports a read-only folder", async () => {
    const dir = await tempDir();
    const locked = join(dir, "locked");
    await mkdir(locked);
    await chmod(locked, 0o555);
    try {
      await expect(resolveTargetFolder({ defaultFolder: dir, queryFinder: async () => locked })).rejects.toMatchObject({
        code: "folder-read-only",
      });
    } finally {
      await chmod(locked, 0o755);
    }
  });
});

describe("paths", () => {
  it("expands ~ and defaults to the Desktop", () => {
    expect(expandHome("~/x", "/Users/me")).toBe("/Users/me/x");
    expect(defaultFolderFromPref("", "/Users/me")).toBe("/Users/me/Desktop");
    expect(defaultFolderFromPref(" ~/Notes ", "/Users/me")).toBe("/Users/me/Notes");
  });

  it("labels the fallback folder", () => {
    expect(describeTarget({ kind: "fallback", path: "/Users/me/Desktop", reason: "no-window" }, "/Users/me")).toBe(
      "~/Desktop (default folder)",
    );
    expect(describeTarget({ kind: "finder", path: "/tmp" }, "/Users/me")).toBe("/tmp");
  });
});
