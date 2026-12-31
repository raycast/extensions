import { create } from "fontkitten";
import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface Font {
  name: string;
  path: string;
  isSystem: boolean;
  styles: string[];
  isPinned?: boolean;
  postScriptNames: string[];
}

interface FontFile {
  path: string;
  isSystem: boolean;
  typefaces: { family: string; style: string; _name: string }[];
}

// Some Windows symbol fonts expose UTF-16BE names as single-byte strings in fontkitten.
function windowsName(value: string | null): string {
  if (!value) return "";
  return value.includes("\0") ? new TextDecoder("utf-16be").decode(Buffer.from(value, "latin1")) : value;
}

async function readWindowsFonts(directory: string, isSystem: boolean) {
  const entries = await readdir(directory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    // Windows creates the per-user Fonts directory on the first install.
    if (!isSystem && error.code === "ENOENT") return [];
    throw error;
  });
  const files: FontFile[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !/\.(ttf|otf|ttc|otc)$/i.test(entry.name)) continue;
    const path = join(directory, entry.name);
    try {
      // Read one file at a time. A single font collection can be tens of megabytes.
      const source = create(await readFile(path));
      const faces = source.isCollection ? source.fonts : [source];
      const typefaces = faces.map((face) => ({
        family: windowsName(face.getName("preferredFamily") || face.familyName),
        style: windowsName(face.getName("preferredSubfamily") || face.subfamilyName),
        _name: windowsName(face.postscriptName),
      }));
      files.push({ path, isSystem, typefaces });
    } catch (error) {
      console.warn(`Could not read font ${entry.name}`, error);
    }
  }
  return files;
}

export function groupFonts(files: FontFile[]): Font[] {
  const families = new Map<string, Font>();
  for (const file of files) {
    for (const { family, style, _name } of file.typefaces) {
      if (!family || family.startsWith(".")) continue;
      let font = families.get(family);
      if (!font) {
        font = { name: family, path: file.path, isSystem: file.isSystem, styles: [], postScriptNames: [] };
        families.set(family, font);
      }
      if (style && !font.styles.includes(style)) font.styles.push(style);
      if (_name && !font.postScriptNames.includes(_name)) font.postScriptNames.push(_name);
    }
  }
  return Array.from(families.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getWindowsFonts(systemDirectory: string, userDirectory: string): Promise<Font[]> {
  // Prefer the user's file for families installed in both locations.
  const user = await readWindowsFonts(userDirectory, false);
  const system = await readWindowsFonts(systemDirectory, true);
  return groupFonts([...user, ...system]);
}

export async function getInstalledFonts(): Promise<Font[]> {
  if (process.platform === "win32") {
    // Raycast doesn't always pass Windows directory variables to extensions.
    const script = `
      $paths = [Environment]::GetFolderPath('Fonts'), [Environment]::GetFolderPath('LocalApplicationData')
      $bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $paths -Compress))
      [Console]::OpenStandardOutput().Write($bytes, 0, $bytes.Length)
    `;
    const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
      windowsHide: true,
      timeout: 10000,
    });
    const [system, local] = JSON.parse(stdout);
    if (!system || !local) throw new Error("Windows font directories are unavailable");
    return getWindowsFonts(system, join(local, "Microsoft", "Windows", "Fonts"));
  }

  const { stdout } = await execFileAsync("/usr/sbin/system_profiler", ["SPFontsDataType", "-json"], {
    maxBuffer: 10 * 1024 * 1024,
  });
  const files: Omit<FontFile, "isSystem">[] = JSON.parse(stdout).SPFontsDataType;
  return groupFonts(files.map((file) => ({ ...file, isSystem: file.path.startsWith("/System") })));
}
