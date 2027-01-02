/**
 * Real-filesystem regression tests for write, backup, symlink, and path
 * containment safety (`lib/zsh.ts`, `lib/section-writer.ts`, `utils/sanitize.ts`).
 *
 * Uses temporary directories, real symlinks, and real file permissions (no
 * mocked `fs/promises`) so missing-file initialization/recovery, transactional
 * non-destructive backup restore, raw-byte preservation, broken-symlink refusal,
 * and canonical path containment are verified against actual OS behavior.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  mkdirSync,
  symlinkSync,
  lstatSync,
  statSync,
  readdirSync,
  chmodSync,
  existsSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getPreferenceValues, LocalStorage, trash } from "@raycast/api";
import {
  readZshrcFile,
  readZshrcFileRaw,
  writeZshrcFile,
  restoreFromBackup,
  getBackupInfo,
  readBackupFile,
  deleteBackup,
  resolveBackupPath,
  checkZshrcAccess,
} from "../lib/zsh";
import { addAliasesToZshrc, addSingleAliasToZshrc } from "../lib/section-writer";
import { getHistory } from "../lib/history";
import { validateFilePath, validateFilePathForWrite } from "../utils/sanitize";
import { FileNotFoundError, FileTooLargeError } from "../utils/errors";
import { FILE_CONSTANTS } from "../constants";

let testRoot: string;
let fakeHome: string;
let originalHome: string | undefined;
let memoryStorage: Map<string, string>;

function setCustomZshrc(targetPath: string): void {
  vi.mocked(getPreferenceValues).mockReturnValue({
    enableCustomZshrcPath: true,
    customZshrcPath: targetPath,
    configFileType: "zshrc",
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  memoryStorage = new Map();
  vi.mocked(LocalStorage.getItem).mockImplementation(async (key: string) => memoryStorage.get(key));
  vi.mocked(LocalStorage.setItem).mockImplementation(async (key: string, value: string | number | boolean) => {
    memoryStorage.set(key, String(value));
  });
  vi.mocked(LocalStorage.clear).mockImplementation(async () => {
    memoryStorage.clear();
  });

  testRoot = mkdtempSync(join(tmpdir(), "zshrc-safety-"));
  fakeHome = join(testRoot, "home");
  mkdirSync(fakeHome, { recursive: true });
  originalHome = process.env["HOME"];
  process.env["HOME"] = fakeHome;
});

afterEach(async () => {
  await LocalStorage.clear();
  if (originalHome === undefined) {
    delete process.env["HOME"];
  } else {
    process.env["HOME"] = originalHome;
  }
  rmSync(testRoot, { recursive: true, force: true });
});

describe("Real-filesystem write, backup, symlink, and containment safety", () => {
  describe("missing config initialization and recovery", () => {
    it("throws FileNotFoundError (not generic ReadError) when ~/.zshrc genuinely does not exist", async () => {
      const missingZshrc = join(fakeHome, ".zshrc");
      setCustomZshrc(missingZshrc);

      await expect(readZshrcFile()).rejects.toThrow(FileNotFoundError);
      await expect(readZshrcFileRaw()).rejects.toThrow(FileNotFoundError);
    });

    it("creates a new ~/.zshrc when adding an alias collection or single alias with no existing file", async () => {
      const newZshrc = join(fakeHome, ".zshrc");
      setCustomZshrc(newZshrc);

      const batchResult = await addAliasesToZshrc("Git", [{ name: "gs", value: "git status" }]);
      expect(batchResult.success).toBe(true);
      expect(existsSync(newZshrc)).toBe(true);
      expect(readFileSync(newZshrc, "utf8")).toContain("alias gs='git status'");

      unlinkSync(newZshrc);
      const singleResult = await addSingleAliasToZshrc({ name: "ll", value: "ls -la" }, "Shell");
      expect(singleResult.success).toBe(true);
      expect(readFileSync(newZshrc, "utf8")).toContain("alias ll='ls -la'");
    });

    it("restores cleanly from .zshrc.bak even when the live ~/.zshrc was deleted", async () => {
      const zshrc = join(fakeHome, ".zshrc");
      writeFileSync(`${zshrc}.bak`, "alias recovered='yes'\n", { mode: 0o600 });
      setCustomZshrc(zshrc);

      const result = await restoreFromBackup();
      expect(result.hadPreviousConfig).toBe(false);
      expect(readFileSync(zshrc, "utf8")).toBe("alias recovered='yes'\n");
      // Backup stays intact when recreating a deleted live config
      expect(readFileSync(`${zshrc}.bak`, "utf8")).toBe("alias recovered='yes'\n");
    });
  });

  describe("non-destructive backup restore and raw-byte preservation", () => {
    it("preserves the current live version in both .bak and History when restoring v1 over v2", async () => {
      const zshrc = join(fakeHome, ".zshrc");
      writeFileSync(zshrc, "alias v='1'\n", { mode: 0o640 });
      setCustomZshrc(zshrc);

      await writeZshrcFile("alias v='2'\n");
      expect(readFileSync(zshrc, "utf8")).toBe("alias v='2'\n");
      expect(await readBackupFile()).toBe("alias v='1'\n");
      expect(statSync(`${zshrc}.bak`).mode & 0o777).toBe(0o600);

      const result = await restoreFromBackup();
      expect(result.hadPreviousConfig).toBe(true);
      expect(result.backupRotated).toBe(true);
      expect(result.historySaved).toBe(true);
      expect(readFileSync(zshrc, "utf8")).toBe("alias v='1'\n");
      expect(await readBackupFile()).toBe("alias v='2'\n");
      expect(statSync(zshrc).mode & 0o777).toBe(0o640);

      const history = await getHistory();
      expect(history[0]?.description).toBe("Restore from backup");
      expect(history[0]?.previousContent).toBe("alias v='2'\n");
    });

    it("preserves non-UTF-8 raw bytes faithfully in .bak and on restore, skipping lossy History save", async () => {
      const zshrc = join(fakeHome, ".zshrc");
      const rawBytes = Buffer.from([0x61, 0x6c, 0x69, 0x61, 0x73, 0x20, 0x78, 0x3d, 0x27, 0xff, 0xfe, 0x27, 0x0a]);
      writeFileSync(zshrc, rawBytes);
      setCustomZshrc(zshrc);

      await writeZshrcFile("alias updated='ok'\n");
      expect(readFileSync(`${zshrc}.bak`).equals(rawBytes)).toBe(true);

      // Restore rawBytes back into live; live was UTF-8 so History saves cleanly
      const firstRestore = await restoreFromBackup();
      expect(readFileSync(zshrc).equals(rawBytes)).toBe(true);
      expect(firstRestore.historySaved).toBe(true);

      // Restore again while live has non-UTF-8 bytes -> skips History to avoid U+FFFD corruption, preserves bytes in .bak
      const secondRestore = await restoreFromBackup();
      expect(secondRestore.backupRotated).toBe(true);
      expect(secondRestore.historySaved).toBe(false);
      expect(secondRestore.liveNotUtf8ForHistory).toBe(true);
      expect(readFileSync(`${zshrc}.bak`).equals(rawBytes)).toBe(true);
    });

    it("recovers when live file grew past MAX_FILE_SIZE, moving it to .bak and skipping History cleanly", async () => {
      const zshrc = join(fakeHome, ".zshrc");
      const oversized = `${"a".repeat(200)}\n`.repeat(Math.ceil((FILE_CONSTANTS.MAX_FILE_SIZE + 4096) / 201));
      writeFileSync(zshrc, oversized);
      writeFileSync(`${zshrc}.bak`, "alias small='1'\n");
      setCustomZshrc(zshrc);

      const result = await restoreFromBackup();
      expect(result.hadPreviousConfig).toBe(true);
      expect(result.backupRotated).toBe(true);
      expect(result.historySaved).toBe(false);
      expect(result.liveTooLargeForHistory).toBe(true);
      expect(readFileSync(zshrc, "utf8")).toBe("alias small='1'\n");
      expect(readFileSync(`${zshrc}.bak`, "utf8")).toBe(oversized);
    });

    it("rejects oversized backups in readBackupFile and restoreFromBackup", async () => {
      const zshrc = join(fakeHome, ".zshrc");
      const oversized = "x".repeat(FILE_CONSTANTS.MAX_FILE_SIZE + 1024);
      writeFileSync(zshrc, "alias ok='1'\n");
      writeFileSync(`${zshrc}.bak`, oversized);
      setCustomZshrc(zshrc);

      expect(await readBackupFile()).toBeNull();
      await expect(restoreFromBackup()).rejects.toThrow(FileTooLargeError);
      expect(readFileSync(zshrc, "utf8")).toBe("alias ok='1'\n");
    });

    it("reports historySaved=false when LocalStorage fails during restore", async () => {
      const zshrc = join(fakeHome, ".zshrc");
      writeFileSync(zshrc, "alias v='2'\n");
      writeFileSync(`${zshrc}.bak`, "alias v='1'\n");
      setCustomZshrc(zshrc);

      vi.mocked(LocalStorage.setItem).mockRejectedValueOnce(new Error("Quota exceeded"));
      const result = await restoreFromBackup();

      expect(result.hadPreviousConfig).toBe(true);
      expect(result.backupRotated).toBe(true);
      expect(result.historySaved).toBe(false);
      expect(readFileSync(zshrc, "utf8")).toBe("alias v='1'\n");
      expect(readFileSync(`${zshrc}.bak`, "utf8")).toBe("alias v='2'\n");
    });

    it("cleans up exclusive temp files and leaves no .tmp-* files behind on success", async () => {
      const zshrc = join(fakeHome, ".zshrc");
      writeFileSync(zshrc, "alias a='1'\n");
      setCustomZshrc(zshrc);

      await writeZshrcFile("alias a='2'\n");
      const leftover = readdirSync(fakeHome).filter((name) => name.includes(".tmp-"));
      expect(leftover).toHaveLength(0);
    });
  });

  describe("symlinked config end-to-end", () => {
    it("creates, inspects, reads, restores, and deletes backups consistently behind a symlink", async () => {
      const dotfilesDir = join(fakeHome, "dotfiles");
      mkdirSync(dotfilesDir, { recursive: true });
      const realZshrc = join(dotfilesDir, ".zshrc");
      const linkZshrc = join(fakeHome, ".zshrc");

      writeFileSync(realZshrc, "alias env='v1'\n");
      symlinkSync(realZshrc, linkZshrc);
      setCustomZshrc(linkZshrc);

      await writeZshrcFile("alias env='v2'\n");

      expect(lstatSync(linkZshrc).isSymbolicLink()).toBe(true);
      expect(readFileSync(realZshrc, "utf8")).toBe("alias env='v2'\n");

      const resolvedBackup = await resolveBackupPath();
      expect(resolvedBackup.endsWith("/dotfiles/.zshrc.bak")).toBe(true);
      expect(existsSync(`${linkZshrc}.bak`)).toBe(false);

      const info = await getBackupInfo();
      expect(info.exists).toBe(true);
      expect(info.path).toBe(resolvedBackup);
      expect(await readBackupFile()).toBe("alias env='v1'\n");

      await restoreFromBackup();
      expect(lstatSync(linkZshrc).isSymbolicLink()).toBe(true);
      expect(readFileSync(realZshrc, "utf8")).toBe("alias env='v1'\n");
      expect(await readBackupFile()).toBe("alias env='v2'\n");

      await deleteBackup();
      expect(vi.mocked(trash)).toHaveBeenCalledWith(resolvedBackup);
    });

    it("fails closed on broken symlinks with clear error details and leaves symlink untouched", async () => {
      const missingTarget = join(fakeHome, "dotfiles", "missing.zshrc");
      const brokenLink = join(fakeHome, ".zshrc");
      symlinkSync(missingTarget, brokenLink);
      setCustomZshrc(brokenLink);

      expect(await validateFilePath(brokenLink)).toBe(false);
      expect(await validateFilePathForWrite(brokenLink)).toBe(false);

      const accessInfo = await checkZshrcAccess();
      expect(accessInfo.exists).toBe(false);
      expect(accessInfo.readable).toBe(false);
      expect(accessInfo.writable).toBe(false);
      expect(accessInfo.reason).toMatch(/broken symlink/i);

      const backupInfo = await getBackupInfo();
      expect(backupInfo.exists).toBe(false);
      expect(backupInfo.error).toMatch(/broken symlink/i);

      await expect(writeZshrcFile("alias oops='1'\n")).rejects.toThrow(/broken symlink/i);
      expect(lstatSync(brokenLink).isSymbolicLink()).toBe(true);
      expect(existsSync(missingTarget)).toBe(false);
    });

    it("refuses symlinked and directory .bak paths across write, read, restore, and delete", async () => {
      const zshrc = join(fakeHome, ".zshrc");
      const victim = join(fakeHome, "victim.txt");
      writeFileSync(zshrc, "alias a='1'\n");
      writeFileSync(victim, "keep-me");
      symlinkSync(victim, `${zshrc}.bak`);
      setCustomZshrc(zshrc);

      await expect(writeZshrcFile("alias a='2'\n")).rejects.toThrow(/symlinked backup/i);
      expect(await readBackupFile()).toBeNull();
      expect((await getBackupInfo()).error).toMatch(/symlinked backup/i);
      await expect(restoreFromBackup()).rejects.toThrow(/symlinked backup/i);
      await expect(deleteBackup()).rejects.toThrow(/symlinked backup/i);
      expect(vi.mocked(trash)).not.toHaveBeenCalled();
      expect(readFileSync(victim, "utf8")).toBe("keep-me");

      // Directory .bak must also be refused before trash()
      unlinkSync(`${zshrc}.bak`);
      mkdirSync(`${zshrc}.bak`);
      expect((await getBackupInfo()).error).toMatch(/directory/i);
      await expect(deleteBackup()).rejects.toThrow(/directory/i);
      expect(vi.mocked(trash)).not.toHaveBeenCalled();
    });
  });

  describe("canonical and component-aware home containment (sanitize.ts)", () => {
    it("allows in-home directories whose name begins with two dots (e.g. $HOME/..dotfiles)", async () => {
      const dotdotDir = join(fakeHome, "..dotfiles");
      mkdirSync(dotdotDir, { recursive: true });
      const target = join(dotdotDir, ".zshrc");
      const link = join(fakeHome, ".zshrc");
      writeFileSync(target, "alias ok='1'\n");
      symlinkSync(target, link);

      expect(await validateFilePath(link)).toBe(true);
      expect(await validateFilePathForWrite(link)).toBe(true);
      expect(await validateFilePath(target)).toBe(true);
    });

    it("rejects sibling directories sharing a textual prefix with HOME (e.g. home2 vs home)", async () => {
      const siblingHome = join(testRoot, "home2");
      mkdirSync(siblingHome, { recursive: true });
      const siblingFile = join(siblingHome, ".zshrc");
      writeFileSync(siblingFile, "alias x='1'\n");

      expect(await validateFilePath(siblingFile)).toBe(false);
      expect(await validateFilePathForWrite(siblingFile)).toBe(false);
    });

    it("allows read-only viewing for in-home symlinks and symlinked parents outside HOME, while blocking writes, backups, and Trash", async () => {
      const outsideDir = join(testRoot, "outside");
      mkdirSync(outsideDir, { recursive: true });
      const outsideFile = join(outsideDir, "secret.zsh");
      writeFileSync(outsideFile, "export SECRET=1\n");
      writeFileSync(`${outsideFile}.bak`, "export OLD_SECRET=1\n");

      // Case 1: direct file symlink inside HOME pointing outside HOME (e.g. Nix home-manager)
      const escapeLink = join(fakeHome, ".zshrc");
      symlinkSync(outsideFile, escapeLink);
      setCustomZshrc(escapeLink);

      // Read-only viewing works
      expect(await validateFilePath(escapeLink)).toBe(true);
      expect(await readZshrcFile()).toBe("export SECRET=1\n");
      expect(await readZshrcFileRaw()).toBe("export SECRET=1\n");

      // Writes, backups, restore, and Trash stay strictly blocked
      expect(await validateFilePathForWrite(escapeLink)).toBe(false);
      await expect(writeZshrcFile("alias x='1'\n")).rejects.toThrow(/read-only.*outside your home directory/i);
      expect(readFileSync(outsideFile, "utf8")).toBe("export SECRET=1\n");

      const accessInfo = await checkZshrcAccess();
      expect(accessInfo.exists).toBe(true);
      expect(accessInfo.readable).toBe(true);
      expect(accessInfo.writable).toBe(false);
      expect(accessInfo.reason).toMatch(/read-only.*outside your home directory/i);

      expect(await readBackupFile()).toBeNull();
      expect((await getBackupInfo()).error).toMatch(/read-only.*outside your home directory/i);
      await expect(restoreFromBackup()).rejects.toThrow(/outside your home directory/i);
      await expect(deleteBackup()).rejects.toThrow(/outside your home directory/i);
      expect(vi.mocked(trash)).not.toHaveBeenCalled();

      // Case 2: symlinked parent directory inside HOME pointing outside HOME (e.g. /Volumes dotfiles)
      const escapeDir = join(fakeHome, "escape-dir");
      symlinkSync(outsideDir, escapeDir);
      const viaParentLink = join(escapeDir, "secret.zsh");
      setCustomZshrc(viaParentLink);

      expect(await validateFilePath(viaParentLink)).toBe(true);
      expect(await readZshrcFile()).toBe("export SECRET=1\n");
      expect(await validateFilePathForWrite(viaParentLink)).toBe(false);
      await expect(writeZshrcFile("alias y='2'\n")).rejects.toThrow(/read-only.*outside your home directory/i);

      // Case 3: missing file inside outside-home symlinked parent -> FileNotFoundError on read, refused on write (never creates outside HOME)
      const missingViaParentLink = join(escapeDir, "new.zshrc");
      setCustomZshrc(missingViaParentLink);
      await expect(readZshrcFile()).rejects.toThrow(FileNotFoundError);
      expect(await validateFilePathForWrite(missingViaParentLink)).toBe(false);
      await expect(addAliasesToZshrc("Git", [{ name: "gs", value: "git status" }])).rejects.toThrow(
        /outside your home directory/i,
      );
      expect(existsSync(join(outsideDir, "new.zshrc"))).toBe(false);
    });

    it("rejects paths whose parent component is a regular file (ENOTDIR)", async () => {
      const parentFile = join(fakeHome, "not-a-dir");
      writeFileSync(parentFile, "hello");
      const impossibleChild = join(parentFile, ".zshrc");
      setCustomZshrc(impossibleChild);

      expect(await validateFilePath(impossibleChild)).toBe(false);
      expect(await validateFilePathForWrite(impossibleChild)).toBe(false);
      const accessInfo = await checkZshrcAccess();
      expect(accessInfo.writable).toBe(false);
      expect(accessInfo.reason).toMatch(/not a directory/i);
    });

    it("rejects directories and unexpanded ~ paths for write", async () => {
      const dirPath = join(fakeHome, ".config");
      mkdirSync(dirPath, { recursive: true });

      expect(await validateFilePath(dirPath)).toBe(false);
      expect(await validateFilePathForWrite(dirPath)).toBe(false);
      expect(await validateFilePathForWrite("~/.zshrc")).toBe(false);
    });

    it("rejects unreadable (0o000) files for read and read-only (0o444) files for write", async () => {
      const file = join(fakeHome, ".zshrc");
      writeFileSync(file, "alias ro='1'\n");
      const isNonRoot = typeof process.getuid !== "function" || process.getuid() !== 0;
      try {
        chmodSync(file, 0o444);
        expect(await validateFilePath(file)).toBe(true);
        if (isNonRoot) {
          expect(await validateFilePathForWrite(file)).toBe(false);
        }

        chmodSync(file, 0o000);
        if (isNonRoot) {
          expect(await validateFilePath(file)).toBe(false);
          expect(await validateFilePathForWrite(file)).toBe(false);
        }
      } finally {
        chmodSync(file, 0o600);
      }
    });
  });
});
