import { createHash, createPublicKey, verify } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, renameSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { readInstalledApp } from "./installed-apps";
import { whileQuit } from "./running-apps";
import { run } from "./system";
import { BundlePackage, InstalledApp } from "./types";
import { isNewer } from "./versions";

const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

async function download(url: string, destination: string): Promise<void> {
  const response = await fetch(url, { headers: { "User-Agent": "raycast-auto-updates" } });
  if (!response.ok || !response.body) throw new Error(`Download failed with status ${response.status}`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(destination));
}

export async function verifyIntegrity(file: string, integrity: BundlePackage["integrity"]): Promise<void> {
  if (integrity.kind === "sha512") {
    const hash = createHash("sha512");
    await pipeline(createReadStream(file), hash);
    if (hash.digest("base64") !== integrity.digest) throw new Error("The download does not match its checksum");
    return;
  }
  const key = createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(integrity.publicKey, "base64")]),
    format: "der",
    type: "spki",
  });
  const isValid = verify(null, await readFile(file), key, Buffer.from(integrity.signature, "base64"));
  if (!isValid) throw new Error("The download is not signed by the app's developer");
}

async function extract(archive: string, format: BundlePackage["format"], destination: string): Promise<void> {
  await mkdir(destination);
  if (format === "zip") {
    await run("/usr/bin/ditto", ["-x", "-k", archive, destination]);
    return;
  }
  if (format === "tar") {
    await run("/usr/bin/tar", ["-xf", archive, "-C", destination]);
    return;
  }
  const mountPoint = `${destination}-volume`;
  await mkdir(mountPoint);
  await run("/usr/bin/hdiutil", [
    "attach",
    archive,
    "-nobrowse",
    "-readonly",
    "-noautoopen",
    "-mountpoint",
    mountPoint,
  ]);
  try {
    const bundles = (await readdir(mountPoint)).filter((name) => name.endsWith(".app"));
    for (const bundle of bundles) {
      await run("/usr/bin/ditto", [join(mountPoint, bundle), join(destination, bundle)]);
    }
  } finally {
    await run("/usr/bin/hdiutil", ["detach", mountPoint, "-force"]);
  }
}

async function findReplacement(folder: string, installed: InstalledApp): Promise<InstalledApp> {
  const entries = await readdir(folder, { withFileTypes: true });
  const folders = [folder, ...entries.filter((entry) => entry.isDirectory()).map((entry) => join(folder, entry.name))];
  for (const candidate of folders.filter((path) => !path.endsWith(".app"))) {
    for (const bundle of (await readdir(candidate)).filter((name) => name.endsWith(".app"))) {
      const app = await readInstalledApp(join(candidate, bundle));
      if (app?.bundleId === installed.bundleId) return app;
    }
  }
  throw new Error(`The download does not contain ${installed.name}`);
}

async function verifySameDeveloper(installed: InstalledApp, replacement: InstalledApp): Promise<void> {
  const output = await run("/usr/bin/codesign", ["--display", "--requirements", "-", installed.path]);
  const requirement = /^designated => (.+)$/m.exec(output)?.[1];
  if (!requirement) throw new Error(`${installed.name} has no developer signature to compare the update with`);
  try {
    await run("/usr/bin/codesign", ["--verify", "--deep", "--strict", `-R=${requirement}`, replacement.path]);
  } catch (cause) {
    throw new Error(`The download is not signed by the developer of ${installed.name}`, { cause });
  }
}

function verifyUpgrade(installed: InstalledApp, replacement: InstalledApp): void {
  if (isNewer(replacement.build, installed.build) || isNewer(replacement.version, installed.version)) return;
  throw new Error(`The download contains ${replacement.version}, which is not newer than ${installed.version}`);
}

async function swap(installedPath: string, replacementPath: string): Promise<void> {
  const folder = dirname(installedPath);
  const staged = join(folder, `.${basename(installedPath)}.staged`);
  const previous = join(folder, `.${basename(installedPath)}.previous`);
  await rm(staged, { recursive: true, force: true });
  await rm(previous, { recursive: true, force: true });
  try {
    await run("/usr/bin/ditto", [replacementPath, staged]);
    renameSync(installedPath, previous);
    renameSync(staged, installedPath);
  } catch (error) {
    if (!existsSync(installedPath) && existsSync(previous)) renameSync(previous, installedPath);
    await rm(staged, { recursive: true, force: true });
    throw error;
  }
  await rm(previous, { recursive: true, force: true });
}

export async function installBundle(installed: InstalledApp, source: BundlePackage): Promise<void> {
  const workspace = await mkdtemp(join(tmpdir(), "raycast-auto-updates-"));
  try {
    const archive = join(workspace, `download.${source.format}`);
    await download(source.url, archive);
    await verifyIntegrity(archive, source.integrity);
    const extracted = join(workspace, "extracted");
    await extract(archive, source.format, extracted);
    const replacement = await findReplacement(extracted, installed);
    await verifySameDeveloper(installed, replacement);
    verifyUpgrade(installed, replacement);

    await whileQuit([installed], () => swap(installed.path, replacement.path));
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}
