import { environment } from "@raycast/api";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { chmod, lstat, mkdir, open, readdir, unlink } from "node:fs/promises";
import { join } from "node:path";

const pending = () => join(environment.supportPath, "pending-screenshots");
const captureId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const maxAge = 30 * 60 * 1000;

async function checkedPath(id: string) {
  if (typeof id !== "string" || !captureId.test(id)) throw new Error("Invalid screenshot ID.");
  if (!(await lstat(pending())).isDirectory()) throw new Error("Invalid screenshot folder.");
  return join(pending(), id + ".png");
}

export async function discard(id: string) {
  await checkedPath(id)
    .then(unlink)
    .catch(() => undefined);
}

async function clearExpired() {
  for (const entry of await readdir(pending(), { withFileTypes: true })) {
    const id = entry.name.slice(0, -4);
    if (!entry.isFile() || !entry.name.endsWith(".png") || !captureId.test(id)) continue;
    const stat = await lstat(join(pending(), entry.name)).catch(() => undefined);
    if (stat && Date.now() - stat.mtimeMs > maxAge) await discard(id);
  }
}

function pickRegion(path: string) {
  return new Promise<void>((resolve, reject) => {
    const picker = execFile(
      "/usr/sbin/screencapture",
      ["-i", "-s", "-x", "-T", "0", "-t", "png", path],
      { timeout: 120000 },
      (error, _stdout, stderr) => {
        if (error) reject(Object.assign(error, { stderr }));
        else resolve();
      },
    );
    // A successful picker can exit before inherited output pipes close.
    picker.once("exit", (code) => {
      if (code === 0) resolve();
    });
  });
}

export async function selectRegion() {
  await mkdir(pending(), { recursive: true, mode: 0o700 });
  const id = randomUUID();
  const path = await checkedPath(id);
  await chmod(pending(), 0o700);
  await clearExpired();
  try {
    await pickRegion(path);
    const stat = await lstat(path).catch(() => undefined);
    if (!stat) return;
    if (!stat.isFile() || stat.nlink !== 1) throw new Error("Invalid screenshot file.");
    await chmod(path, 0o600);
    if (environment.isDevelopment) {
      const delay = Math.max(0, Date.now() - stat.mtime.getTime());
      console.log(`The screenshot was ready ${delay} ms after the last file write.`);
    }
    return id;
  } catch (error) {
    await discard(id);
    // Escape can return exit code 1 without a diagnostic.
    const failure = error as { code?: number; stderr?: string };
    if (failure.code === 1 && !failure.stderr?.trim()) return;
    throw error;
  }
}

export async function readScreenshot(id: string) {
  const path = await checkedPath(id);
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.size < 57 ||
      stat.size > 10 * 1024 * 1024 ||
      Date.now() - stat.mtimeMs > maxAge
    ) {
      throw new Error("The screenshot is too large, missing, or expired.");
    }
    const image = await file.readFile();
    const width = image.readUInt32BE(16);
    const height = image.readUInt32BE(20);
    const pixels = width * height;
    if (
      image.subarray(0, 16).toString("hex") !== "89504e470d0a1a0a0000000d49484452" ||
      image.subarray(-12).toString("hex") !== "0000000049454e44ae426082" ||
      !pixels ||
      pixels > 64_000_000
    ) {
      throw new Error("The screenshot is not a supported PNG.");
    }
    return {
      kind: "screenshot" as const,
      id,
      path,
      width,
      height,
      captured: stat.mtime,
      digest: createHash("sha256").update(image).digest("hex"),
    };
  } finally {
    await file.close();
  }
}
