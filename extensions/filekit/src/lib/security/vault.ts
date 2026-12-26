import { constants as fsConstants } from "node:fs";
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import type { ConflictHandlers, CreateResult } from "../filesystem/create";
import { FileKitError } from "../errors";
import { splitName } from "../filesystem/names";
import { produceViaTemp } from "../filesystem/transfer";
import { CommandError, runFile, spawnFile } from "../shell/run";

const DISKUTIL = "/usr/sbin/diskutil";
/** Folders macOS keeps on every volume; not part of what the user put in. */
const VOLUME_SYSTEM = new Set([
  ".fseventsd",
  ".Spotlight-V100",
  ".Trashes",
  ".TemporaryItems",
  ".DocumentRevisions-V100",
  ".DS_Store",
]);
const HDIUTIL = "/usr/bin/hdiutil";

export interface VaultContext {
  handlers: ConflictHandlers;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}

function checkPassword(password: string) {
  if (password.length < 8) throw new FileKitError("not-supported", "Use a password of at least 8 characters");
  if (/[\0\n]/.test(password)) throw new FileKitError("not-supported", "The password can't contain line breaks");
}

/** True when this macOS has `diskutil image` (macOS 15 and later); older versions use hdiutil. */
async function hasDiskutilImage(): Promise<boolean> {
  try {
    await runFile(DISKUTIL, ["image", "info", "--help"], { timeoutMs: 5000 });
    return true;
  } catch (error) {
    return !(error instanceof CommandError && /not a recognized|Unknown verb|usage: diskutil/i.test(error.stderr));
  }
}

function passwordError(error: unknown): unknown {
  const text = error instanceof CommandError ? error.stderr : error instanceof Error ? error.message : "";
  return /passphrase|authentication|incorrect/i.test(text)
    ? new FileKitError("wrong-password", "Wrong password for this disk image")
    : error;
}

/**
 * Puts files and folders into a new AES-256 encrypted disk image next to the first one. The password
 * goes to macOS on stdin only; it isn't stored, logged or passed as an argument. Several items are
 * first cloned (copy-on-write, so no extra space on APFS) into a private staging folder.
 */
export async function createEncryptedImage(
  paths: string[],
  password: string,
  ctx: VaultContext,
  name?: string,
): Promise<CreateResult> {
  if (paths.length === 0) throw new FileKitError("not-supported", "Select files or folders to protect");
  checkPassword(password);
  const label = name?.trim() || (paths.length === 1 ? splitName(basename(paths[0])).base : "Protected Files");
  const staging = await mkdtemp(join(tmpdir(), "filekit-vault-"));
  try {
    const source = join(staging, label.replace(/[/:]/g, "-"));
    for (const p of paths) {
      await cp(p, join(source, basename(p)), {
        recursive: true,
        errorOnExist: true,
        force: false,
        preserveTimestamps: true,
        verbatimSymlinks: true,
        mode: fsConstants.COPYFILE_FICLONE,
      });
    }
    const modern = await hasDiskutilImage();
    return await produceViaTemp(
      dirname(paths[0]),
      `${label}.dmg`,
      async (temp) => {
        const args = modern
          ? [
              "image",
              "create",
              "from",
              "--encrypt",
              "--stdinpass",
              "--format",
              "UDZO",
              "--volumeName",
              label,
              source,
              temp,
            ]
          : [
              "create",
              "-quiet",
              "-encryption",
              "AES-256",
              "-stdinpass",
              "-format",
              "UDZO",
              "-volname",
              label,
              "-srcfolder",
              source,
              temp,
            ];
        await spawnFile(modern ? DISKUTIL : HDIUTIL, args, {
          input: modern ? password : `${password}\0`,
          signal: ctx.signal,
          timeoutMs: 60 * 60 * 1000,
          onLine: (line) => {
            const m = /(\d+)% completed\]\s*$/.exec(line);
            if (m) ctx.onProgress?.(Number(m[1]) / 100);
          },
        });
      },
      ctx.handlers,
    );
  } finally {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Opens an encrypted disk image with its password and copies its contents into a new folder next to
 * it. The image is mounted privately (hidden from Finder, read-only) and always ejected afterwards.
 */
export async function openEncryptedImage(image: string, password: string, ctx: VaultContext): Promise<CreateResult> {
  const mountRoot = await mkdtemp(join(tmpdir(), "filekit-open-"));
  const mount = join(mountRoot, "volume");
  const modern = await hasDiskutilImage();
  try {
    await spawnFile(
      modern ? DISKUTIL : HDIUTIL,
      modern
        ? ["image", "attach", "--stdinpass", "--readOnly", "--nobrowse", "--mountPoint", mount, image]
        : ["attach", "-quiet", "-stdinpass", "-readonly", "-nobrowse", "-mountpoint", mount, image],
      { input: modern ? password : `${password}\0`, signal: ctx.signal, timeoutMs: 120_000 },
    ).catch((error) => {
      throw passwordError(error);
    });
    try {
      return await produceViaTemp(
        dirname(image),
        `${splitName(basename(image)).base} (opened)`,
        async (folder) => {
          for (const entry of await readdir(mount)) {
            if (VOLUME_SYSTEM.has(entry)) continue;
            await cp(join(mount, entry), join(folder, entry), {
              recursive: true,
              errorOnExist: true,
              force: false,
              preserveTimestamps: true,
              verbatimSymlinks: true,
            });
          }
        },
        ctx.handlers,
        true,
      );
    } finally {
      await runFile(HDIUTIL, ["detach", "-quiet", mount], { timeoutMs: 60_000 }).catch(() =>
        runFile(HDIUTIL, ["detach", "-quiet", "-force", mount], { timeoutMs: 60_000 }).catch(() => undefined),
      );
    }
  } finally {
    await rm(mountRoot, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Whether a disk image is encrypted. */
export async function isEncryptedImage(image: string): Promise<boolean> {
  const { stdout } = await runFile(HDIUTIL, ["isencrypted", image], { timeoutMs: 15_000 });
  return /encrypted:\s*YES/i.test(stdout);
}
