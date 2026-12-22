// Installs and removes the background counter. Raycast only runs an extension when it is
// opened, so counting has to happen in a small app of its own, which launchd keeps running.
import { environment } from "@raycast/api";
import { execFile } from "child_process";
import { chmodSync, closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { promisify } from "util";
import { DATA, DB, LABEL, LOG, PLIST } from "./data";

const run = promisify(execFile);
const SOURCE = join(environment.assetsPath, "Keywrapped.app");
const APP = join(DATA, "Keywrapped.app");
const BIN = join(APP, "Contents/MacOS/Keywrapped");
/** The counter stops by itself once this file is gone, which is the case after an uninstall. */
const MARKER = join(environment.supportPath, "counting");
const DOMAIN = `gui/${process.getuid?.() ?? 501}`;

const version = (app: string) => {
  const plist = join(app, "Contents/Info.plist");
  return existsSync(plist)
    ? readFileSync(plist, "utf8").match(/CFBundleShortVersionString<\/key><string>([^<]+)/)?.[1]
    : undefined;
};

export const updateAvailable = () => existsSync(PLIST) && version(SOURCE) !== version(APP);

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const plist = () => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array>${[BIN, DB, MARKER].map((a) => `<string>${xml(a)}</string>`).join("")}</array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>PathState</key><dict><key>${xml(MARKER)}</key><true/></dict></dict>
  <key>StandardErrorPath</key><string>${xml(LOG)}</string>
</dict></plist>
`;

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function unload() {
  await run("/bin/launchctl", ["bootout", `${DOMAIN}/${LABEL}`]).catch(() => undefined); // not loaded is fine
}

/** Installs or updates the counter, keeping any counts that are already there. */
export async function startCounting() {
  if (!existsSync(SOURCE)) throw new Error("The counter app is missing from this build. Run: npm run build-counter");
  mkdirSync(DATA, { recursive: true, mode: 0o700 });
  chmodSync(DATA, 0o700);
  closeSync(openSync(DB, "a", 0o600));
  chmodSync(DB, 0o600);

  await unload();
  if (version(SOURCE) !== version(APP) || !existsSync(BIN)) {
    rmSync(APP, { recursive: true, force: true });
    cpSync(SOURCE, APP, { recursive: true });
    chmodSync(BIN, 0o755);
    // macOS ties the permission to the exact app, so an updated one has to ask again.
    await run("/usr/bin/tccutil", ["reset", "ListenEvent", "local.keywrapped"]).catch(() => undefined);
  }
  mkdirSync(environment.supportPath, { recursive: true });
  writeFileSync(MARKER, "");
  writeFileSync(LOG, "");
  mkdirSync(dirname(PLIST), { recursive: true });
  writeFileSync(PLIST, plist());

  for (let attempt = 1; ; attempt++) {
    try {
      await run("/bin/launchctl", ["bootstrap", DOMAIN, PLIST]);
      break;
    } catch (e) {
      if (attempt === 5) throw e; // launchd needs a moment after an unload
      await pause(500);
    }
  }
  // Give the counter a moment to say whether it still needs the permission.
  for (let i = 0; i < 10 && !readFileSync(LOG, "utf8"); i++) await pause(300);
}

/** Removes the counter. The counts and the PDFs stay. */
export async function stopCounting() {
  await unload();
  for (const path of [PLIST, APP, MARKER, LOG]) rmSync(path, { recursive: true, force: true });
  await run("/usr/bin/tccutil", ["reset", "ListenEvent", "local.keywrapped"]).catch(() => undefined);
}

/** If Raycast cleared its support folder but the extension is still here, carry on counting. */
export function keepCounting() {
  if (!existsSync(PLIST) || existsSync(MARKER) || !readFileSync(PLIST, "utf8").includes(xml(MARKER))) return;
  mkdirSync(environment.supportPath, { recursive: true });
  writeFileSync(MARKER, "");
}
