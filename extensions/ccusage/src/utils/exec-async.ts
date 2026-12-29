import { execFile } from "child_process";
import { promisify } from "util";
import { getExecOptions } from "./exec-options";
import { resolveWindowsCommand } from "./windows-command";

/** Run a command with an argument array, never through a shell, so paths need no quoting. */
export async function execCommand(command: string, args: string[]): Promise<{ stdout: string }> {
  const options = getExecOptions();
  const isWindows = process.platform === "win32";
  const invocation = isWindows ? resolveWindowsCommand(command, args, options.env.PATH) : { file: command, args };

  return promisify(execFile)(invocation.file, invocation.args, { ...options, ...(isWindows && { windowsHide: true }) });
}
