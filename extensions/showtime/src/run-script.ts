import { closeMainWindow, environment, showHUD } from "@raycast/api";
import { execFile } from "child_process";
import { createHash } from "crypto";
import { existsSync, readFileSync } from "fs";
import { join } from "path";

type Script = "demo" | "exit-demo";

function run(command: string, args: string[]): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    execFile(command, args, { windowsHide: true }, (error, stdout, stderr) => {
      resolve({ ok: !error, output: stdout.trim() || stderr.trim() || error?.message || "" });
    });
  });
}

// Windows ships a C# compiler with .NET Framework, so build the helper once and reuse it.
// The file name carries a hash of the source, so an updated extension rebuilds it
async function helper(): Promise<string> {
  const source = join(environment.assetsPath, "Showtime.cs");
  const hash = createHash("sha256").update(readFileSync(source)).digest("hex").slice(0, 12);
  const exe = join(environment.supportPath, `showtime-${hash}.exe`);
  if (existsSync(exe)) return exe;

  const dotnet = join(process.env.SystemRoot ?? "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319");
  const build = await run(join(dotnet, "csc.exe"), [
    "/nologo",
    "/optimize+",
    "/target:exe",
    `/out:${exe}`,
    `/reference:${join(dotnet, "System.Web.Extensions.dll")}`,
    source,
  ]);
  if (!build.ok) throw new Error(`Couldn't build the Showtime helper: ${build.output}`);
  return exe;
}

export async function runScript(name: Script): Promise<void> {
  // Close Raycast first so the window you were using is the active one again
  await closeMainWindow();

  let message: string;
  try {
    message = (await run(await helper(), [name])).output;
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }

  await showHUD(message || "Done");
}
