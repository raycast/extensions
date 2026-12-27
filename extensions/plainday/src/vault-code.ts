// For the tests: the vault's own code, so they run what Obsidian runs rather than a copy.
//
// - vaultScript(path): one of Obsidian PM's scripts, read from the obsidian-pm clone's `main` with
//   `git show`, never from its working tree, which is also the dev vault and may hold a branch
//   under test. `main` is the code Plainday is built from. OBSIDIAN_PM points to another clone
//   (default ~/src/obsidian-pm), and OBSIDIAN_PM_REF picks another commit, to find which one broke
//   a test.
// - vaultClass(file): one of its class files, from plugin/src/commands/, startup/ or shared/
//   (obsidian-pm's OBS-271), from plugin/src/classes/ at a commit from before that, or from
//   Config/Scripts/CustomJS/ at one from before OBS-270.
// - classParts(source): a class file as an expression to evaluate, and the names it imports. Since
//   OBS-271 a class file is a module (its imports, then `export default class`); the import lines
//   go, so a test passes those names in as stand-ins, and a file from before is read as it is.
// - obsidianMoment(): Obsidian's own moment, `lib/moment.min.js` in its app bundle, so the tests
//   use the version the vault reports (window.moment.version) and CalNav needs no moment of its
//   own. It's read from the newest update in ~/Library/Application Support/obsidian, else from
//   the app's own bundle.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const OBSIDIAN_PM = process.env.OBSIDIAN_PM ?? join(homedir(), "src", "obsidian-pm");
export const OBSIDIAN_PM_REF = process.env.OBSIDIAN_PM_REF ?? "main";

/** Stops the test run with a message saying what to set */
function fail(message: string): never {
  console.log(`FAIL ${message}`);
  process.exit(1);
}

/** A file from the obsidian-pm repository at OBSIDIAN_PM_REF, by its path there ("plugin/src/shared/eventLog.js") */
export function vaultScript(path: string): string {
  if (!existsSync(join(OBSIDIAN_PM, ".git")))
    fail(`there's no obsidian-pm clone at ${OBSIDIAN_PM}: set OBSIDIAN_PM to one`);
  try {
    return execFileSync("git", ["-C", OBSIDIAN_PM, "show", `${OBSIDIAN_PM_REF}:${path}`], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (e) {
    const why = String((e as { stderr?: string }).stderr ?? (e as Error).message).trim();
    fail(`couldn't read ${path} at ${OBSIDIAN_PM_REF} in ${OBSIDIAN_PM} (set OBSIDIAN_PM or OBSIDIAN_PM_REF): ${why}`);
  }
}

/** The class files at OBSIDIAN_PM_REF, by name: in plugin/src/commands/, startup/ and shared/ since OBS-271 */
let classPaths: Map<string, string> | null = null;
/** Where they were before: plugin/src/classes/ since OBS-270, Config/Scripts/CustomJS/ before that */
let oldFolder: string | null = null;

/** One of Obsidian PM's class files at OBSIDIAN_PM_REF, by its name ("plan.js") */
export function vaultClass(file: string): string {
  if (classPaths === null) {
    let listed = "";
    try {
      listed = execFileSync("git", ["-C", OBSIDIAN_PM, "ls-tree", "-r", "--name-only", OBSIDIAN_PM_REF, "plugin/src"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch {
      // No plugin/src at that commit: from before OBS-270
    }
    const paths = listed.split("\n").filter((p) => /^plugin\/src\/(commands|startup|shared)\/[^/]+\.js$/.test(p));
    classPaths = new Map(paths.filter((p) => !p.endsWith("/index.js")).map((p) => [p.split("/").pop()!, p]));
    oldFolder = listed.split("\n").some((p) => p.startsWith("plugin/src/classes/"))
      ? "plugin/src/classes"
      : "Config/Scripts/CustomJS";
  }
  return vaultScript(classPaths.get(file) ?? `${oldFolder}/${file}`);
}

/**
 * A class file as an expression to evaluate, `(<the class>)`, and the names it imports. A module
 * (obsidian-pm since OBS-271) loses its import lines, each left blank so line numbers stay, and its
 * `export default`; a file from before is a bare class already, and imports nothing.
 */
export function classParts(source: string): { expression: string; imports: string[] } {
  const lines = source.split("\n");
  const at = lines.findIndex((l) => /^export default class [A-Za-z_$][\w$]*/.test(l));
  if (at < 0) return { expression: source, imports: [] };
  const imports: string[] = [];
  const out = lines.map((line, i) => {
    if (i === at) return line.replace(/^export default /, "");
    if (i > at) return line;
    const named = /^import \{([^}]*)\} from "[^"]+";\s*$/.exec(line);
    const all = /^import \* as ([A-Za-z_$][\w$]*) from "[^"]+";\s*$/.exec(line);
    if (named)
      imports.push(
        ...named[1]
          .split(",")
          .map((n) => n.trim())
          .filter(Boolean),
      );
    else if (all) imports.push(all[1]);
    else if (/^(import|export)\b/.test(line)) throw new Error(`a class file line the tests can't read: ${line.trim()}`);
    else return line;
    return "";
  });
  return { expression: out.join("\n"), imports };
}

const UPDATES = join(homedir(), "Library", "Application Support", "obsidian");
const APP_BUNDLE = "/Applications/Obsidian.app/Contents/Resources/obsidian.asar";

/** The newest update Obsidian downloaded (obsidian-1.15.1.asar), else the app's own bundle */
function obsidianBundle(): string | null {
  const version = (name: string) =>
    name
      .match(/^obsidian-(\d+)\.(\d+)\.(\d+)\.asar$/)
      ?.slice(1)
      .map(Number) ?? null;
  const newer = (a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  const updates = existsSync(UPDATES)
    ? readdirSync(UPDATES)
        .filter((name) => version(name))
        .sort((a, b) => newer(version(b)!, version(a)!))
    : [];
  if (updates.length) return join(UPDATES, updates[0]);
  return existsSync(APP_BUNDLE) ? APP_BUNDLE : null;
}

/** One file out of an Electron asar archive: a JSON header listing each file's offset and size, then the files */
function fromAsar(archive: string, path: string[]): string {
  const buf = readFileSync(archive);
  const headerSize = buf.readUInt32LE(4);
  const header = JSON.parse(buf.subarray(16, 16 + buf.readUInt32LE(12)).toString("utf8"));
  let entry = header;
  for (const part of path) entry = entry?.files?.[part];
  if (!entry || entry.offset === undefined) throw new Error(`${path.join("/")} isn't in ${archive}`);
  const start = 8 + headerSize + Number(entry.offset);
  return buf.subarray(start, start + entry.size).toString("utf8");
}

export type Moment = ((...args: unknown[]) => unknown) & { version: string; locale(name?: string): string };

let moment: Moment | null = null;

/** Obsidian's moment, loaded once */
export function obsidianMoment(): Moment {
  if (moment) return moment;
  const bundle = obsidianBundle();
  if (!bundle) fail(`Obsidian isn't installed: its app bundle isn't in ${UPDATES} or at ${APP_BUNDLE}`);
  const module = { exports: {} as Moment };
  try {
    new Function("module", "exports", "define", fromAsar(bundle, ["lib", "moment.min.js"]))(
      module,
      module.exports,
      undefined,
    );
  } catch (e) {
    fail(`couldn't load moment from ${bundle}: ${(e as Error).message}`);
  }
  if (typeof module.exports !== "function") fail(`${bundle}'s lib/moment.min.js didn't give a moment function`);
  moment = module.exports;
  moment.locale("en");
  return moment;
}
