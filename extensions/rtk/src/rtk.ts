import { getPreferenceValues } from "@raycast/api";
import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import { parseHistory, parseReport, type Period } from "./stats";

const run = promisify(execFile);

export function defaultPeriod(): Period {
  return getPreferenceValues<Preferences>().period ?? "7";
}

async function findExecutable() {
  const custom = getPreferenceValues<Preferences>()
    .executable?.trim()
    .replace(/^~\//, homedir() + "/");
  const search = custom
    ? [custom]
    : [
        "/opt/homebrew/bin/rtk",
        "/usr/local/bin/rtk",
        join(homedir(), ".local/bin/rtk"),
        join(homedir(), ".cargo/bin/rtk"),
        ...(process.env.PATH ?? "")
          .split(":")
          .filter(isAbsolute)
          .map((dir) => join(dir, "rtk")),
      ];
  for (const file of new Set(search)) {
    if (!isAbsolute(file)) continue;
    try {
      await access(file, constants.X_OK);
      if ((await stat(file)).isFile()) return file;
    } catch {
      /* Try the next installation location. */
    }
  }
  throw new Error(
    custom
      ? "Check the RTK executable path in Preferences."
      : "Install RTK or set its executable path in Preferences.",
  );
}

async function gain(view: "--daily" | "--history"): Promise<unknown> {
  const executable = await findExecutable();
  try {
    const { stdout } = await run(
      executable,
      ["gain", view, "--format", "json"],
      {
        timeout: 10000,
        maxBuffer: 8 * 1024 * 1024,
        env: { ...process.env, RTK_TELEMETRY_DISABLED: "1" },
      },
    );
    return JSON.parse(stdout);
  } catch {
    // execFile errors can contain private CLI output.
    throw new Error(
      "Run rtk gain " +
        view +
        " --format json in Terminal and check that RTK is up to date.",
    );
  }
}

export async function getReport() {
  return parseReport(await gain("--daily"));
}

export async function getHistory() {
  return parseHistory(await gain("--history"));
}
