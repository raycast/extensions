import { runAppleScript } from "@raycast/utils";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";

const runExecutable = promisify(execFile);
const PMSET_PATH = "/usr/bin/pmset";
const READ_TIMEOUT_MS = 5_000;
const AUTHORIZATION_TIMEOUT_MS = 60_000;

export async function readPmset(...args: string[]): Promise<string> {
  const { stdout } = await runExecutable(PMSET_PATH, args, { encoding: "utf8", timeout: READ_TIMEOUT_MS });
  return stdout;
}

async function sudoUsesTouchId(): Promise<boolean> {
  const configuration = await readFile("/etc/pam.d/sudo_local", "utf8")
    .catch(() => readFile("/etc/pam.d/sudo", "utf8"))
    .catch(() => "");
  return /^auth\s+sufficient\s+pam_tid\.so$/m.test(configuration);
}

export async function writePmset(...args: string[]): Promise<void> {
  if (await sudoUsesTouchId()) {
    await runExecutable("/usr/bin/sudo", [PMSET_PATH, ...args], { timeout: AUTHORIZATION_TIMEOUT_MS });
    return;
  }

  await runAppleScript(
    `on run arguments
      set commandLine to quoted form of (item 1 of arguments)
      repeat with argumentValue in (rest of arguments)
        set commandLine to commandLine & " " & quoted form of (contents of argumentValue)
      end repeat
      do shell script commandLine with administrator privileges
    end run`,
    [PMSET_PATH, ...args],
    { timeout: AUTHORIZATION_TIMEOUT_MS },
  );
}
