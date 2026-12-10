import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { environment } from "@raycast/api";

const HELPER_NAME = "OpenCameraHelper";
const PID_FILE = path.join(os.tmpdir(), "open-camera-menu-bar-helper.pid");
const CONFIG_FILE = path.join(os.tmpdir(), "open-camera-menu-bar-config.json");

export type GridCameraConfig = {
  vertical: boolean;
  horizontal: boolean;
  mirror: boolean;
};

function readRunningPid(): number | null {
  try {
    const pid = parseInt(fs.readFileSync(PID_FILE, "utf8").trim(), 10);
    if (!Number.isInteger(pid) || pid <= 0) return null;
    process.kill(pid, 0); // throws when the process is gone
    return pid;
  } catch {
    return null;
  }
}

function prepareHelper(helperPath: string) {
  if (!fs.existsSync(helperPath)) {
    throw new Error("Camera helper is missing. Reinstall the extension.");
  }
  try {
    fs.accessSync(helperPath, fs.constants.X_OK);
  } catch {
    fs.chmodSync(helperPath, 0o755);
  }
}

/**
 * Opens the camera window with grid lines, or brings it to the front when it is already open.
 * Safe to call more than once: the helper also refuses to start a second instance.
 */
export function openGridCamera(config: GridCameraConfig) {
  const runningPid = readRunningPid();
  if (runningPid !== null) {
    process.kill(runningPid, "SIGUSR1");
    return;
  }

  const helperPath = path.join(environment.assetsPath, HELPER_NAME);
  prepareHelper(helperPath);
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config));

  const child = spawn(helperPath, ["--config", CONFIG_FILE, "--pid", PID_FILE], {
    detached: true,
    stdio: "ignore",
  });
  child.on("error", (error) => console.error("Camera helper failed to launch", error));
  child.unref();
}
