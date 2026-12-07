import { environment } from "@raycast/api";
import { execFile } from "child_process";
import { createHash } from "crypto";
import { existsSync, mkdirSync, readFileSync } from "fs";
import { join } from "path";

interface RunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

function execBinary(command: string, args: string[]): Promise<RunResult> {
  return new Promise((resolve) => {
    execFile(
      command,
      args,
      { windowsHide: true, maxBuffer: 16 * 1024 * 1024, encoding: "utf8" },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          stdout: (stdout ?? "").trim(),
          stderr: (stderr ?? "").trim() || error?.message || "",
        });
      },
    );
  });
}

let cachedExePromise: Promise<string> | undefined;

// Windows ships a C# compiler with .NET Framework 4 along with WPF UIAutomation assemblies,
// so compile the helper once and reuse it across runs. The filename includes a source hash
// so updates rebuild automatically.
async function ensureHelper(): Promise<string> {
  const source = join(environment.assetsPath, "ReEdge.cs");
  const hash = createHash("sha256").update(readFileSync(source)).digest("hex").slice(0, 12);
  mkdirSync(environment.supportPath, { recursive: true });
  const exe = join(environment.supportPath, `re-edge-${hash}.exe`);
  if (existsSync(exe)) return exe;

  const dotnet = join(process.env.SystemRoot || "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319");
  const wpf = join(dotnet, "WPF");

  const build = await execBinary(join(dotnet, "csc.exe"), [
    "/nologo",
    "/optimize+",
    "/target:exe",
    `/out:${exe}`,
    `/reference:${join(wpf, "UIAutomationClient.dll")}`,
    `/reference:${join(wpf, "UIAutomationTypes.dll")}`,
    `/reference:${join(wpf, "WindowsBase.dll")}`,
    source,
  ]);

  if (!build.ok) {
    throw new Error(`Couldn't build the Re-Edge helper: ${build.stderr || build.stdout}`);
  }
  return exe;
}

export async function getHelperExe(): Promise<string> {
  if (!cachedExePromise) {
    cachedExePromise = ensureHelper().catch((err) => {
      cachedExePromise = undefined;
      throw err;
    });
  }
  return cachedExePromise;
}

export async function runHelper(args: string[]): Promise<string> {
  const exe = await getHelperExe();
  const res = await execBinary(exe, args);
  if (!res.ok) {
    throw new Error(res.stderr || res.stdout || "Re-Edge helper failed");
  }
  return res.stdout;
}
