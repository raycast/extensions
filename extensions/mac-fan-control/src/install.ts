import { environment } from "@raycast/api";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { access, chmod, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { runAppleScript } from "@raycast/utils";

const run = promisify(execFile);

export const CORE_PATH = "/usr/local/bin/fan_control";
export const SUDOERS_PATH = "/etc/sudoers.d/macos-fan-control";

// The helper is compiled from the C source shipped in assets, so the Store has
// nothing opaque to trust: the exact source that runs as root is in the repo.
const CORE_SOURCE = "fan_control.c";
const XCRUN = "/usr/bin/xcrun";
const XCODE_SELECT = "/usr/bin/xcode-select";

// The prompt waits for the user, so it outlives the helper's default timeout.
const PROMPT_TIMEOUT_MILLISECONDS = 300_000;
const COMPILE_TIMEOUT_MILLISECONDS = 120_000;

export const TOOLCHAIN_MESSAGE =
  "The Xcode Command Line Tools are required to build the fan helper.";

export interface InstallState {
  installed: boolean;
  passwordless: boolean;
  toolchain: boolean;
}

async function allows(command: string, args: string[]): Promise<boolean> {
  try {
    await run(command, args);
    return true;
  } catch {
    return false;
  }
}

async function isExecutable(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

// `xcrun` only resolves a compiler when the Command Line Tools are installed, so
// asking it is the same question the build below will ask.
export async function hasToolchain(): Promise<boolean> {
  return allows(XCRUN, ["--find", "clang"]);
}

export async function readInstallState(): Promise<InstallState> {
  const [installed, toolchain] = await Promise.all([
    isExecutable(CORE_PATH),
    hasToolchain(),
  ]);
  const passwordless =
    installed && (await allows("/usr/bin/sudo", ["-n", "-l", CORE_PATH]));
  return { installed, passwordless, toolchain };
}

// The client reports these two messages when the helper is missing or the rule
// is gone; both are fixed by the setup command.
export function needsSetup(error: Error): boolean {
  return /is not installed|NOPASSWD rule is missing/.test(error.message);
}

export function needsToolchain(error: Error): boolean {
  return error.message.includes(TOOLCHAIN_MESSAGE);
}

export async function installToolchain(): Promise<void> {
  await run(XCODE_SELECT, ["--install"]);
}

function appleScriptLiteral(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

// Runs as root from one authorisation prompt. The helper arrives as $1, the hash
// of the binary just compiled as $2 and the user name as $3, so no value is ever
// spliced into shell text. Existing directories are checked, never re-owned, and
// the staged file is only installed when it still matches the compiled helper.
const INSTALL_SCRIPT = [
  "set -e",
  "if [ ! -d /usr/local ]; then /usr/bin/install -o root -g wheel -m 0755 -d /usr/local; fi",
  "if [ ! -d /usr/local/bin ]; then /usr/bin/install -o root -g wheel -m 0755 -d /usr/local/bin; fi",
  "for directory in /usr/local /usr/local/bin; do",
  '  [ "$(/usr/bin/stat -f %Su "$directory")" = root ] || { echo "$directory is not owned by root, so a passwordless rule there would be unsafe" >&2; exit 3; }',
  '  [ "$(/usr/bin/stat -f %OLp "$directory")" = 755 ] || { echo "$directory is writable by other users, so a passwordless rule there would be unsafe" >&2; exit 4; }',
  "done",
  'actual="$(/usr/bin/shasum -a 256 "$1" | /usr/bin/cut -d " " -f 1)"',
  '[ "$actual" = "$2" ] || { echo "The staged helper does not match the binary just compiled from the bundled source, so nothing was installed" >&2; exit 5; }',
  '/usr/bin/install -o root -g wheel -m 0755 "$1" /usr/local/bin/fan_control',
  'rule="$(/usr/bin/mktemp /tmp/macos-fan-control-sudoers.XXXXXX)"',
  `trap '/bin/rm -f "$rule"' EXIT`,
  `printf '%s ALL=(root) NOPASSWD: %s\\n' "$3" /usr/local/bin/fan_control > "$rule"`,
  '/usr/sbin/visudo -cqf "$rule" || { echo "The generated sudoers rule failed validation, so nothing was installed" >&2; exit 6; }',
  '/usr/bin/install -o root -g wheel -m 0440 "$rule" /etc/sudoers.d/macos-fan-control',
  '/usr/sbin/visudo -cqf /etc/sudoers || { echo "The sudoers file no longer validates" >&2; exit 7; }',
  "/usr/local/bin/fan_control status --json >/dev/null",
].join("\n");

const INSTALL_APPLE_SCRIPT = [
  "on run argv",
  "set binary to quoted form of (item 1 of argv)",
  "set hash to quoted form of (item 2 of argv)",
  "set userName to quoted form of (item 3 of argv)",
  `do shell script "/bin/sh -c " & quoted form of "${appleScriptLiteral(INSTALL_SCRIPT)}" & " mac-fan-control " & binary & " " & hash & " " & userName with administrator privileges`,
  "end run",
].join("\n");

// Same flags as `make -C core` in triuzzi/macos-fan-control, so the binary the
// extension builds is the one that project's install script would build.
async function compileHelper(destination: string): Promise<void> {
  await run(
    XCRUN,
    [
      "clang",
      "-O2",
      "-Wall",
      "-Wextra",
      "-Wno-unused-parameter",
      "-o",
      destination,
      join(environment.assetsPath, CORE_SOURCE),
      "-framework",
      "IOKit",
      "-framework",
      "CoreFoundation",
    ],
    { timeout: COMPILE_TIMEOUT_MILLISECONDS },
  );
}

export async function installCore(): Promise<void> {
  const userName = userInfo().username;
  if (!/^[A-Za-z0-9._-]+$/.test(userName)) {
    throw new Error(`Unsupported user name: ${userName}`);
  }
  if (!(await hasToolchain())) {
    throw new Error(TOOLCHAIN_MESSAGE);
  }

  const stagingDirectory = await mkdtemp(join(tmpdir(), "mac-fan-control-"));
  const stagedBinary = join(stagingDirectory, "fan_control");
  try {
    await compileHelper(stagedBinary);
    await chmod(stagedBinary, 0o755);
    const compiledHash = createHash("sha256")
      .update(await readFile(stagedBinary))
      .digest("hex");
    await runAppleScript(
      INSTALL_APPLE_SCRIPT,
      [stagedBinary, compiledHash, userName],
      { timeout: PROMPT_TIMEOUT_MILLISECONDS },
    );
  } finally {
    await rm(stagingDirectory, { recursive: true, force: true });
  }
}

export function isCancelled(error: unknown): boolean {
  return /User canceled|-128/.test(error instanceof Error ? error.message : "");
}
