import { unzipSync } from "fflate";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const expectedHash = "baf4f9612277c7e4ec5e4bdf0ff0a0487b25b5b7c159224bd910fe6f2957d4a2";

export async function installQalc(archive: Uint8Array, supportPath: string) {
  const hash = createHash("sha256").update(archive).digest("hex");
  if (hash !== expectedHash) {
    throw new Error("Failed to verify file integrity: expected " + expectedHash + " got " + hash);
  }

  const files = unzipSync(archive, {
    filter({ name }) {
      if (name.endsWith("/")) return false;
      if (
        !name.startsWith("qalculate/") ||
        name.split("/").some((part) => !part || part.includes("\0") || /[\\:]|[. ]$/.test(part))
      ) {
        throw new Error("Invalid path in qalc archive.");
      }
      return true;
    },
  });
  if (!files["qalculate/qalc.exe"]) throw new Error("Missing qalc executable.");

  // Write regular files only and publish the installation once it is complete.
  const staging = await mkdtemp(path.join(supportPath, "qalc-"));
  try {
    for (const [name, data] of Object.entries(files)) {
      const dest = path.join(staging, name);
      await mkdir(path.dirname(dest), { recursive: true });
      await writeFile(dest, data, { flag: "wx" });
    }
    const destination = path.join(supportPath, "qalc");
    const previous = staging + "-previous";
    // Windows cannot rename a directory over a partial installation.
    let movedPrevious = false;
    try {
      await rename(destination, previous);
      movedPrevious = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }

    try {
      await rename(staging, destination);
    } catch (error) {
      if (movedPrevious) await rename(previous, destination);
      throw error;
    }

    if (movedPrevious) {
      await rm(previous, { recursive: true, force: true }).catch((error) => {
        console.warn("Could not remove the previous qalc installation", error);
      });
    }
  } catch (error) {
    await rm(staging, { force: true, recursive: true });
    throw error;
  }
}
