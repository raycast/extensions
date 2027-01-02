import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { envValue } from "../paths";
import { resolveExecutable } from "./resolve";

/** Programs Grove offers actions for, when they are installed. */
export interface Tools {
  /** VS Code: Code.exe (or code.cmd) on Windows, the app bundle on macOS. */
  vsCode?: string;
  /** Windows Terminal (wt.exe) on Windows, Terminal.app on macOS. */
  terminal?: string;
  /** Windows: pwsh.exe, else powershell.exe (runs .ps1 scripts as administrator). */
  powerShell: string;
  /** macOS: Rider.app, which opens .sln and .slnx files. */
  rider?: string;
}

export interface FindToolsOptions {
  env?: NodeJS.ProcessEnv;
  home?: string;
  /** Finds a command on PATH. Default: {@link resolveExecutable}. */
  resolve?: (command: string) => string | undefined;
  /** Default: fs.existsSync. */
  exists?: (p: string) => boolean;
}

export function findTools(platform: NodeJS.Platform = process.platform, options: FindToolsOptions = {}): Tools {
  const env = options.env ?? process.env;
  const resolve = options.resolve ?? ((command: string) => resolveExecutable(command, { env }));
  const exists = options.exists ?? fs.existsSync;
  const first = (candidates: string[]) => candidates.find((c) => exists(c));

  if (platform === "win32") {
    const p = path.win32;
    let vsCode: string | undefined;
    const cmd = resolve("code");
    if (cmd) {
      // code.cmd sits in <install>\bin; starting Code.exe directly avoids a console window.
      const exe = p.resolve(p.dirname(cmd), "..", "Code.exe");
      vsCode = exists(exe) ? exe : cmd;
    } else {
      const localAppData = envValue(env, "LOCALAPPDATA", platform);
      const programFiles = envValue(env, "ProgramFiles", platform);
      vsCode = first([
        ...(localAppData ? [p.join(localAppData, "Programs", "Microsoft VS Code", "Code.exe")] : []),
        ...(programFiles ? [p.join(programFiles, "Microsoft VS Code", "Code.exe")] : []),
      ]);
    }
    const terminal = resolve("wt.exe");
    return {
      ...(vsCode ? { vsCode } : {}),
      ...(terminal ? { terminal } : {}),
      powerShell: resolve("pwsh.exe") ?? "powershell.exe",
    };
  }

  const p = path.posix;
  const appFolders = ["/Applications", p.join(options.home ?? os.homedir(), "Applications")];
  const app = (name: string) => first(appFolders.map((folder) => p.join(folder, name)));
  const vsCode = app("Visual Studio Code.app");
  const rider = app("Rider.app");
  const terminal =
    first(["/System/Applications/Utilities/Terminal.app", "/Applications/Utilities/Terminal.app"]) ?? "Terminal";
  return {
    ...(vsCode ? { vsCode } : {}),
    terminal,
    powerShell: "pwsh",
    ...(rider ? { rider } : {}),
  };
}
