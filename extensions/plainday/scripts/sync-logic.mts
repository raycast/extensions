// Refreshes assets/timeReport.js, the timer's own copy of Obsidian PM's time-entry logic, from the
// `main` branch of an obsidian-pm clone: OBSIDIAN_PM, or ~/src/obsidian-pm, as in src/vault-code.ts.
// It reads `main` through git, never the clone's files on disk: that clone is also Obsidian PM's dev
// vault, where a branch under test may be checked out. Run it with `npm run sync-logic`.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Where the logic lives in obsidian-pm, and where the copy lives here. The class files moved to
// plugin/src/classes/ in obsidian-pm's OBS-270, and into plugin/src/commands/ in OBS-271; a `main`
// from before a move has it at an older path.
export const SOURCE = "plugin/src/commands/timeReport.js";
export const OLD_SOURCES = ["plugin/src/classes/timeReport.js", "Config/Scripts/CustomJS/timeReport.js"];
export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const COPY = path.join(REPO, "assets/timeReport.js");
export const CLONE = process.env.OBSIDIAN_PM ?? path.join(os.homedir(), "src/obsidian-pm");

// The clone's `main`: its commit and that commit's timeReport.js, byte for byte, from SOURCE or,
// in a commit from before a move, the first of OLD_SOURCES it has. Null when there's no clone; an
// error when the folder isn't a clone with a `main` branch, or that commit has none of them.
export function mainLogic(clone = CLONE): { commit: string; subject: string; text: Buffer } | null {
  if (!fs.existsSync(clone)) return null;
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", clone, ...args], { maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  // One commit for both reads, so the file and the commit named agree even if `main` moves meanwhile
  const full = git("rev-parse", "--verify", "main^{commit}").toString().trim();
  const has = (file: string) => {
    try {
      git("cat-file", "-e", `${full}:${file}`);
      return true;
    } catch {
      return false;
    }
  };
  return {
    commit: full.slice(0, 7),
    subject: git("log", "-1", "--format=%s", full).toString().trim(),
    text: git("show", `${full}:${[SOURCE, ...OLD_SOURCES].find(has) ?? SOURCE}`),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let main;
  try {
    main = mainLogic();
  } catch (error) {
    const stderr = (error as { stderr?: Buffer }).stderr?.toString().trim();
    console.error(`Couldn't read ${SOURCE} from main in ${CLONE}: ${stderr || String(error)}`);
    process.exit(1);
  }
  if (!main) {
    console.error(`No obsidian-pm clone at ${CLONE}; set OBSIDIAN_PM to one`);
    process.exit(1);
  }
  const same = fs.existsSync(COPY) && fs.readFileSync(COPY).equals(main.text);
  if (!same) fs.writeFileSync(COPY, main.text);
  console.log(
    `${same ? "Already up to date with" : "Updated assets/timeReport.js to"} obsidian-pm main at ${main.commit}: ${main.subject}`,
  );
}
