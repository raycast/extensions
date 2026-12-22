import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import { vi } from "vitest";

// the KeePassXC application holding the `keepassxc-cli` of the PATH
const CLI = fs.realpathSync(execFileSync("which", ["keepassxc-cli"], { encoding: "utf8" }).trim());

// `@raycast/api` for the modules running the real CLI, which is looked up in its KeePassXC application
const environment = { supportPath: os.tmpdir() };
const getApplications = vi.fn(async () => [
  { name: "KeePassXC", path: CLI.replace("/Contents/MacOS/keepassxc-cli", "") },
]);
const showToast = vi.fn();
const Toast = { Style: { Failure: "failure" } };

export { environment, getApplications, showToast, Toast };
