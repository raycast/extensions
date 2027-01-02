import { execFile } from "node:child_process";
import { promisify } from "node:util";

const executeFile = promisify(execFile);
type DiagnosticCommand = (
  command: string,
  args: string[],
) => Promise<{ stdout: string }>;
const runDiagnostic: DiagnosticCommand = (command, args) =>
  executeFile(command, args, { timeout: 2000, maxBuffer: 256 * 1024 });

/** 只检查主程序；Chrome 正常运行时也可能映射已删除的缓存文件。 */
export function hasUnlinkedChromeExecutable(output: string, pid: string) {
  if (!output.startsWith(`p${pid}\n`)) return false;
  return output.split(/(?=^f)/m).some((record) => {
    const fields = record.trim().split("\n");
    return (
      fields[0] === "ftxt" &&
      fields.includes("k0") &&
      fields.some(
        (field) =>
          field === "n/Google Chrome" ||
          field.endsWith("/Google Chrome.app/Contents/MacOS/Google Chrome"),
      )
    );
  });
}

// execFile 的 message 包含整段 JXA 和参数，里面的错误码和网址都不是诊断依据。
export function browserErrorMessage(error: unknown) {
  if (error instanceof Error && "stderr" in error) {
    if ("killed" in error && error.killed) return "ETIMEDOUT";
    return String(error.stderr || ("code" in error ? error.code : ""));
  }
  return error instanceof Error ? error.message : String(error);
}

/** 仅在自动化失败时调用；多实例或诊断失败时不猜测具体原因。 */
export async function chromeExecutableWasReplaced(
  run: DiagnosticCommand = runDiagnostic,
) {
  try {
    const args = ["-x", "-u", String(process.getuid!()), "Google Chrome"];
    const pid = (await run("/usr/bin/pgrep", args)).stdout.trim();
    if (!/^[1-9]\d*$/.test(pid)) return false;
    const { stdout } = await run("/usr/sbin/lsof", [
      "-a",
      "-p",
      pid,
      "-d",
      "txt",
      "+L1",
      "-F",
      "pfnk",
    ]);
    if (!hasUnlinkedChromeExecutable(stdout, pid)) return false;
    // Chrome 可能恰好退出或重启；不要把旧进程的检查结果用于新进程。
    return (await run("/usr/bin/pgrep", args)).stdout.trim() === pid;
  } catch {
    return false;
  }
}

export async function diagnoseChromeAutomationError(
  error: unknown,
  inspect = chromeExecutableWasReplaced,
): Promise<unknown> {
  const message = browserErrorMessage(error);
  if (message.includes("-1743") && (await inspect()))
    return new Error("CHROME_RESTART_REQUIRED", { cause: error });
  return error;
}
