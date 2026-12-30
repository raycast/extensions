import { execFile, spawn } from "node:child_process";
import { homedir, tmpdir } from "node:os";
import { dirname } from "node:path";
import { promisify } from "node:util";
import { verifyBrewExecutable } from "./status";

const run = promisify(execFile);
export const formula = "stevelacey/tap/proton-vpn-cli";

export const canInstallClient = (arch: NodeJS.Architecture = process.arch) => arch === "arm64";

export async function installClient(brew: string, lockFD?: number, arch: NodeJS.Architecture = process.arch) {
  if (!canInstallClient(arch)) throw new Error("New CLI installations require Apple Silicon");
  if (!(await verifyBrewExecutable(brew))) throw new Error("Unexpected brew path");
  // Never run the helper or feed passwords to Homebrew. Keep package logs out of Raycast.
  return new Promise<boolean>((resolve) => {
    const child = spawn(brew, ["install", formula], {
      cwd: homedir(),
      stdio: ["ignore", "ignore", "ignore", lockFD ?? "ignore"],
      env: {
        HOME: homedir(),
        TMPDIR: tmpdir(),
        PATH: dirname(brew) + ":/usr/bin:/bin:/usr/sbin:/sbin",
        LANG: "en_US.UTF-8",
        HOMEBREW_NO_SUDO: "1",
        HOMEBREW_NO_ANALYTICS: "1",
        GIT_TERMINAL_PROMPT: "0",
      },
    });
    child.once("error", () => resolve(false));
    child.once("close", (code) => resolve(code === 0));
  });
}

export async function requestDeveloperTools(arch: NodeJS.Architecture = process.arch) {
  if (!canInstallClient(arch)) throw new Error("New CLI installations require Apple Silicon");
  await run("/usr/bin/xcode-select", ["--install"], { timeout: 15000 });
}
