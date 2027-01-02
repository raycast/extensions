import { readdir, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isFarhopEnabled } from "./farhop-backend";
import { readFarhopJson } from "./farhop-cli";
import { parseRdpFileContent } from "./protocols";

export type RdpProfile = {
  name: string;
  filePath: string;
  host?: string;
  port?: number;
  username?: string;
};

function expandHome(input: string): string {
  if (input === "~") return os.homedir();
  if (input.startsWith("~/") || input.startsWith("~\\")) {
    return path.join(os.homedir(), input.slice(2));
  }
  return input;
}

export async function readRdpProfiles(folderPreference?: string): Promise<RdpProfile[]> {
  const raw = folderPreference?.trim();
  if (!raw) return [];
  if (isFarhopEnabled()) {
    const profiles = await readFarhopJson<(Omit<RdpProfile, "filePath"> & { file_path: string })[]>(
      "list-rdp-profiles",
      JSON.stringify({ folder: raw }),
    );
    return profiles.map(({ file_path, ...profile }) => ({ ...profile, filePath: file_path }));
  }

  const folderPath = expandHome(raw);
  let entries;
  try {
    entries = await readdir(folderPath, { withFileTypes: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not read .rdp folder: ${message}`);
  }

  const profiles: RdpProfile[] = [];
  for (const entry of entries) {
    if (!entry.isFile() && !entry.isSymbolicLink()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (ext !== ".rdp" && ext !== ".rdpw") continue;

    const filePath = path.join(folderPath, entry.name);
    try {
      if (!(await stat(filePath)).isFile()) continue;
    } catch {
      continue;
    }
    const name = path.basename(entry.name, path.extname(entry.name));
    let parsed: { host?: string; port?: number; username?: string } = {};
    try {
      const bytes = await readFile(filePath);
      const encoding =
        bytes[0] === 0xff && bytes[1] === 0xfe
          ? "utf-16le"
          : bytes[0] === 0xfe && bytes[1] === 0xff
            ? "utf-16be"
            : "utf-8";
      parsed = parseRdpFileContent(new TextDecoder(encoding).decode(bytes));
    } catch {
      // Still list the profile even if its contents cannot be parsed.
    }
    profiles.push({ name, filePath, ...parsed });
  }

  return profiles.sort((a, b) => a.name.localeCompare(b.name));
}

export function findRdpProfileByName(profiles: RdpProfile[], query: string | undefined): RdpProfile | undefined {
  const needle = query?.trim().toLowerCase();
  if (!needle) return undefined;
  return profiles.find((profile) => profile.name.toLowerCase() === needle);
}
