import fs from "node:fs";
import path from "node:path";

/**
 * What an earlier version kept in the extension's support folder for Spotify
 * downloads: the spotDL program it downloaded (about 40 MB) and a download of
 * it that was cut short, a private home folder with spotDL's settings (the
 * Spotify keys among them), and a fingerprint of those keys.
 */
const LEFTOVERS = [
  "spotdl",
  "spotdl.exe",
  "spotdl.download",
  "spotdl.exe.download",
  "spotdl-home",
  "spotdl-creds.fingerprint",
];

/**
 * Spotify downloads were removed in December 2026: delete what they left in
 * `supportDir`, so neither the program nor the keys stay on disk. Only these
 * names inside the support folder are touched; a spotDL the user installed
 * themselves, and its own settings in their home folder, are left alone.
 * Never throws: a file that won't go must not get in the way of a download.
 */
export async function removeSpotdlLeftovers(supportDir: string): Promise<void> {
  await Promise.all(
    LEFTOVERS.map((name) =>
      fs.promises.rm(path.join(supportDir, name), { recursive: true, force: true }).catch(() => undefined),
    ),
  );
}
