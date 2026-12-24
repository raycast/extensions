import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";

const exec = promisify(execFile);
const cliLocation = "Contents/MacOS/SpencerCLI";
const cliTimeoutMs = 10_000;
const missingSpencer = "Install a version of Spencer that includes SpencerCLI in Applications.";
const startingUp = /^Error: (Spencer is not running\.|Failed to get layouts list)/m;

function spencerAppPaths() {
  const override = process.env.SPENCER_APP_PATH;
  return override ? [override] : ["/Applications/Spencer.app", join(homedir(), "Applications", "Spencer.app")];
}

async function findSpencer() {
  for (const appPath of spencerAppPaths()) {
    const cliPath = join(appPath, cliLocation);
    try {
      await access(cliPath, constants.X_OK);
      return { appPath, cliPath };
    } catch {
      // Try the next application directory.
    }
  }
  throw new Error(missingSpencer);
}

async function runCli(cliPath: string, args: string[]) {
  let stdout: string;
  let stderr: string;
  try {
    ({ stdout, stderr } = await exec(cliPath, args, { timeout: cliTimeoutMs }));
  } catch (error) {
    const output = error as { stdout?: string; stderr?: string };
    const message = [output.stderr, output.stdout].filter(Boolean).join("\n").trim();
    throw message ? new Error(message) : error;
  }

  const failure = [stderr, stdout].join("\n").match(/^Error:.*$/m);
  if (failure) throw new Error(failure[0]);
  return stdout;
}

async function readList({ appPath, cliPath }: Awaited<ReturnType<typeof findSpencer>>) {
  try {
    return await runCli(cliPath, ["--list"]);
  } catch (error) {
    if (!(error instanceof Error && startingUp.test(error.message))) throw error;
    await exec("/usr/bin/open", ["-g", appPath], { timeout: 10_000 });
  }

  for (let attempt = 1; ; attempt += 1) {
    await setTimeout(500);
    try {
      return await runCli(cliPath, ["--list"]);
    } catch (error) {
      if (attempt === 12 || !(error instanceof Error && startingUp.test(error.message))) throw error;
    }
  }
}

function parseWorkspaces(output: string) {
  const [header, ...lines] = output.split(/\r?\n/);
  if (/^No (?:saved |available )?layouts(?: found| available)?\.?$/.test(header)) return [];
  if (header !== "Available layouts:") throw new Error("Spencer returned an unexpected workspace list.");
  return [...new Set(lines.filter((line) => line.startsWith("  ") && line.length > 2).map((line) => line.slice(2)))];
}

export async function listWorkspaces() {
  return parseWorkspaces(await readList(await findSpencer()));
}

export async function restoreWorkspace(name: string) {
  const spencer = await findSpencer();
  if (!parseWorkspaces(await readList(spencer)).includes(name)) {
    throw new Error(`Workspace "${name}" is missing. Check its name in Spencer.`);
  }
  await runCli(spencer.cliPath, ["--restore", name]);
}

export function getShortcutSettings() {
  return {
    appPaths: spencerAppPaths(),
    cliLocation,
    cliTimeoutSeconds: cliTimeoutMs / 1_000,
    missingSpencer,
    startingUpPattern: startingUp.source,
  };
}
