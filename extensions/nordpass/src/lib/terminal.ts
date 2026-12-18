import { spawn } from "node:child_process";

export function quotePosixArg(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export function escapeAppleScriptString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export interface OpenTerminalOptions {
  closeOnExit?: boolean;
}

export function buildTerminalShellCommand(commandArgs: string[], options?: OpenTerminalOptions): string {
  const baseCommand = commandArgs.map(quotePosixArg).join(" ");
  return options?.closeOnExit ? `${baseCommand} && exit` : baseCommand;
}

export function openTerminalCommand(commandArgs: string[], options?: OpenTerminalOptions): Promise<void> {
  const shellCommand = buildTerminalShellCommand(commandArgs, options);
  const script = `tell application "Terminal"
  activate
  do script "${escapeAppleScriptString(shellCommand)}"
end tell`;

  return new Promise<void>((resolve, reject) => {
    const child = spawn("osascript", ["-e", script], { shell: false, stdio: "ignore" });
    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Failed to open Terminal (osascript exited with code ${code ?? 1})`));
      }
    });
  });
}
