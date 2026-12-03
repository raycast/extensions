import { environment } from "@raycast/api";
import * as fs from "fs";
import * as path from "path";
import { Game, Library, ARCADE_SYSTEMS } from "../types";
import { Metadata } from "./metadata";

const DEEP_SCAN_SYSTEMS = [
  "PS1",
  "PS2",
  "PSP",
  "SATURN",
  "SEGA_CD",
  "DREAMCAST",
  "GAMECUBE",
  "WII",
  "PC_ENGINE_CD",
  "3DO",
  "NEOGEO_CD",
];

async function walkDir(
  dir: string,
  extensions: string[],
  maxDepth: number,
  currentDepth: number = 0,
  results: string[] = [],
): Promise<string[]> {
  if (currentDepth >= maxDepth) return results;

  try {
    const dirStream = await fs.promises.opendir(dir);

    for await (const entry of dirStream) {
      if (entry.name.startsWith(".") || entry.name.startsWith("$")) continue;

      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        await walkDir(
          fullPath,
          extensions,
          maxDepth,
          currentDepth + 1,
          results,
        );
      } else if (extensions.includes(path.extname(entry.name).toLowerCase())) {
        results.push(fullPath);
      }
    }
  } catch {
    return results;
  }

  return results;
}

// Shared system ROM names checked against these nine arcade DAT catalogs.
const ARCADE_DAT_CORES = new Set([
  "mame_libretro",
  "mame2000_libretro",
  "mame2003_libretro",
  "mame2003_plus_libretro",
  "mame2010_libretro",
  "mame2015_libretro",
  "mame2016_libretro",
  "fbneo_libretro",
  "fbalpha_libretro",
]);

// Only scan-time filters are retained, scoped to the current library.
async function loadSystemRomFilter(lib: Library): Promise<Set<string>> {
  const names = new Set<string>();
  const arcade = ARCADE_SYSTEMS.includes(lib.console);
  const readLine = (line: string) => {
    const [name, rules] = line.trimEnd().split("\t");
    if (!name || !rules) return;

    for (const rule of rules.split(",")) {
      const [core, platform, extension] = rule.split("/");
      if (
        platform === "*" &&
        arcade &&
        extension === "archive" &&
        (core === lib.core ||
          (core === "arcade-dat" && ARCADE_DAT_CORES.has(lib.core)))
      ) {
        names.add(`archive:${name}`);
      } else if (
        core === lib.core &&
        platform === lib.console &&
        /^[a-z0-9]+$/.test(extension)
      ) {
        names.add(`file:${name}.${extension}`);
      }
    }
  };

  try {
    const stream = fs.createReadStream(
      path.join(environment.assetsPath, "system-roms.tsv"),
      { encoding: "utf8", highWaterMark: 4096 },
    );
    let pending = "";
    for await (const chunk of stream) {
      pending += chunk;
      let newline = pending.indexOf("\n");
      while (newline !== -1) {
        readLine(pending.slice(0, newline));
        pending = pending.slice(newline + 1);
        newline = pending.indexOf("\n");
      }
      if (pending.length > 16384) return new Set<string>();
    }
    if (pending) readLine(pending);
    return names;
  } catch {
    // A missing or unreadable filter must not prevent library scanning.
    return new Set<string>();
  }
}

export async function scanLibraries(
  libraries: Library[],
  db: Metadata,
): Promise<Game[]> {
  const games: Game[] = [];

  for (const lib of libraries) {
    if (!fs.existsSync(lib.path)) continue;

    const systemDef = db.systems[lib.console];
    const extensions = systemDef?.extensions || [];

    const maxDepth = DEEP_SCAN_SYSTEMS.includes(lib.console) ? 5 : 1;

    const systemRoms = await loadSystemRomFilter(lib);
    const filePaths = await walkDir(lib.path, extensions, maxDepth);

    for (const fullPath of filePaths) {
      const rawName = path.parse(fullPath).name;
      const extension = path.extname(fullPath).toLowerCase();
      if (
        systemRoms.has(`file:${path.basename(fullPath).toLowerCase()}`) ||
        ((extension === ".zip" || extension === ".7z") &&
          systemRoms.has(`archive:${rawName.toLowerCase()}`))
      ) {
        continue;
      }
      let displayName = rawName;

      if (
        ARCADE_SYSTEMS.includes(lib.console) &&
        db.arcade_names[rawName.toLowerCase()]
      ) {
        displayName = db.arcade_names[rawName.toLowerCase()];
      }

      games.push({
        id: `${lib.id}-${path.basename(fullPath)}`,
        name: displayName,
        path: fullPath,
        console: lib.console,
        libraryId: lib.id,
        core: lib.core,
      });
    }
  }

  return games;
}
