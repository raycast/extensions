import { basename } from "node:path";
import { runAppleScript } from "@raycast/utils";
import { plural } from "./format";
import { getLogger } from "./logger";

const log = getLogger("CoreText");

/**
 * Activate and deactivate fonts by registering the files where they sit with CoreText (persistent,
 * user scope), or unregistering them. Nothing is copied into ~/Library/Fonts.
 *
 * JXA through `osascript` is built into macOS, so this needs no Swift build and no Xcode.
 * A registration is visible to other processes immediately. Registering an already-registered file
 * fails with 105 and unregistering an unregistered one with 201, both of which mean the file is
 * already where we wanted it. A duplicate PostScript name is NOT refused, despite CTFontManager.h,
 * so callers must prevent duplicates themselves.
 */

const ALREADY_REGISTERED = 105;
const NOT_REGISTERED = 201;
const USER_SCOPE = 2;

const SCRIPT = `
ObjC.import("CoreText"); ObjC.import("Foundation");
function run(argv) {
  const op = argv[0], paths = argv.slice(1), out = {};
  for (const p of paths) {
    const url = $.NSURL.fileURLWithPath(p);
    if (op === "status") { out[p] = { scope: $.CTFontManagerGetScopeForURL(url) }; continue; }
    const err = Ref();
    const ok = op === "register"
      ? $.CTFontManagerRegisterFontsForURL(url, ${USER_SCOPE}, err)
      : $.CTFontManagerUnregisterFontsForURL(url, ${USER_SCOPE}, err);
    let error = null, code = null;
    if (!ok && err[0]) { const e = ObjC.castRefToObject(err[0]); error = ObjC.unwrap(e.localizedDescription); code = Number(e.code); }
    out[p] = { ok: Boolean(ok), code: code, error: error };
  }
  return JSON.stringify(out);
}`;

type Outcome = { ok?: boolean; code?: number | null; error?: string | null; scope?: number };

async function call(op: "status" | "register" | "unregister", paths: string[]): Promise<Record<string, Outcome>> {
  if (paths.length === 0) return {};
  const started = performance.now();
  const stdout = await runAppleScript(SCRIPT, [op, ...paths], { language: "JavaScript", timeout: 30_000 });
  const results = JSON.parse(stdout) as Record<string, Outcome>;
  const settled = (r: Outcome) => r.code === ALREADY_REGISTERED || r.code === NOT_REGISTERED;
  log.debug(`${op} ${plural(paths.length, "file", "files")} in ${Math.round(performance.now() - started)} ms`, {
    // A status check covers every library file on every refresh, so its list would drown out real events.
    files: op === "status" ? undefined : paths.map((p) => basename(p)),
    alreadyDone: Object.entries(results)
      .filter(([, r]) => r.ok === false && settled(r))
      .map(([p]) => basename(p)),
    failed: Object.entries(results)
      .filter(([, r]) => r.ok === false && !settled(r))
      .map(([p, r]) => `${basename(p)}: ${r.code} ${r.error}`),
  });
  return results;
}

function throwFailures(paths: string[], results: Record<string, Outcome>, tolerated: number, verb: string) {
  // A path missing from the reply counts as a failure, never as a silent success.
  const failed = paths
    .map((p) => [p, results[p] ?? { ok: false, error: "no result from macOS" }] as const)
    .filter(([, r]) => !r.ok && r.code !== tolerated);
  if (failed.length === 0) return;
  const [path, first] = failed[0];
  const more = failed.length > 1 ? ` (and ${failed.length - 1} more)` : "";
  throw new Error(`macOS couldn't ${verb} ${basename(path)}${more}: ${first.error ?? "unknown error"}`);
}

/** Which of these files are currently registered (active). One `osascript` launch for all of them. */
export async function activeFiles(paths: string[]): Promise<Set<string>> {
  const results = await call("status", paths);
  const missing = paths.filter((p) => !(p in results));
  if (missing.length > 0) throw new Error(`macOS returned no status for ${basename(missing[0])}`);
  return new Set(
    Object.entries(results)
      .filter(([, r]) => (r.scope ?? 0) !== 0)
      .map(([p]) => p),
  );
}

export async function registerFonts(paths: string[]): Promise<void> {
  throwFailures(paths, await call("register", paths), ALREADY_REGISTERED, "activate");
}

export async function unregisterFonts(paths: string[]): Promise<void> {
  throwFailures(paths, await call("unregister", paths), NOT_REGISTERED, "deactivate");
}
