import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nodeWorker, pythonWorker } from "./workers";

export const languages = {
  javascript: "JavaScript (Node.js)",
  typescript: "TypeScript",
  python: "Python",
  go: "Go",
};
export type Language = keyof typeof languages;
export type Mode = "expression" | "snippet";
export type Result = { output: string; type: string; error: boolean };
export type Request = { language: Language; mode: Mode; code: string };
const maxBytes = 64 * 1024;

function goProgram({ code, mode }: Request) {
  if (mode === "snippet" && /^\s*package\s+main\b/m.test(code)) return code;
  const body = mode === "expression" ? `fmt.Println(${code.trim()})` : code;
  return `package main\nimport "fmt"\nfunc main() {\n_ = fmt.Print\n${body}\n}\n`;
}

async function command(request: Request, cwd: string) {
  const { language, mode } = request;
  switch (language) {
    case "go":
      await writeFile(join(cwd, "main.go"), goProgram(request));
      return { executable: "go", args: ["run", "main.go"] };
    case "python":
      return { executable: "python3", args: ["-I", "-X", "utf8", "-c", pythonWorker, mode] };
    default:
      return {
        executable: process.execPath,
        args: ["--disable-warning=ExperimentalWarning", "--input-type=module", "-e", nodeWorker, language, mode],
      };
  }
}

// Inherit the user’s runtime search path, not the extension host’s tokens or Node options.
function runtimeEnv(): NodeJS.ProcessEnv {
  const { HOME, USER, PATH, TMPDIR, LANG } = process.env;
  return {
    HOME,
    USER,
    TMPDIR,
    LANG,
    PATH: [...(PATH ?? "").split(":"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/local/go/bin", "/usr/bin", "/bin"]
      .filter((p) => p.startsWith("/"))
      .join(":"),
    GOENV: "off",
    GOWORK: "off",
    GO111MODULE: "off",
    GOTOOLCHAIN: "local",
    GOPROXY: "off",
  };
}

function failure(output: string): Result {
  return { output, type: "Error", error: true };
}

export async function evaluate(
  request: Request,
  signal: AbortSignal,
  timeout = request.language === "go" ? 30000 : 5000,
): Promise<Result> {
  const cwd = await mkdtemp(join(tmpdir(), "evaluate-"));
  try {
    const { executable, args } = await command(request, cwd);
    if (signal.aborted) return failure("Cancelled");
    return await new Promise<Result>((resolve) => {
      // A separate process group lets cancellation stop Go's compiler and compiled program too.
      const child = spawn(executable, args, {
        cwd,
        // Keep go-build* under the directory removed in finally, even after SIGKILL.
        env: request.language === "go" ? { ...runtimeEnv(), GOTMPDIR: cwd } : runtimeEnv(),
        detached: true,
        stdio: ["pipe", "pipe", "pipe", "pipe"],
      });
      const stdout: Buffer[] = [],
        stderr: Buffer[] = [],
        metadata: Buffer[] = [];
      let bytes = 0;
      let reason: string | undefined;
      function stop(message: string) {
        if (reason) return;
        reason = message;
        if (child.pid) {
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {
            /* already exited */
          }
        }
      }
      const cancel = () => stop("Cancelled");
      signal.addEventListener("abort", cancel, { once: true });
      const timer = setTimeout(() => stop(`Timed out after ${timeout / 1000} seconds`), timeout);
      function collect(target: Buffer[]) {
        return (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > maxBytes) stop("Output exceeded 64 KiB");
          else target.push(chunk);
        };
      }
      child.stdout.on("data", collect(stdout));
      child.stderr.on("data", collect(stderr));
      child.stdio[3]?.on("data", collect(metadata));
      child.stdin.on("error", (error: NodeJS.ErrnoException) => {
        if (error.code !== "EPIPE") stop(error.message);
      });
      child.on("error", (error: NodeJS.ErrnoException) => {
        reason =
          error.code === "ENOENT"
            ? `Cannot find ${executable}. Install ${languages[request.language]} and ensure ${executable} is on your PATH.`
            : error.message;
      });
      child.on("close", (status, killedBy) => {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
        const text = Buffer.concat(stdout).toString();
        const diagnostics = Buffer.concat(stderr).toString().trimEnd();
        const printed = [text.replace(/\n$/, ""), diagnostics].filter(Boolean).join("\n");
        if (reason || status !== 0) {
          const message = reason ?? (printed ? "" : `Process stopped (${killedBy ?? status})`);
          return resolve(failure([printed, message].filter(Boolean).join("\n")));
        }
        const metadataText = Buffer.concat(metadata).toString();
        const separator = metadataText.indexOf("\n");
        // Go and snippets use stdout. Other expressions must send a type header, even for "".
        if (request.mode === "expression" && request.language !== "go" && separator < 1) {
          return resolve(failure([printed, "Process exited without returning a result."].filter(Boolean).join("\n")));
        }
        const type = separator < 0 ? "" : metadataText.slice(0, separator);
        const value = separator < 0 ? "" : metadataText.slice(separator + 1);
        // print() and console.log() have no useful return value when there is already output.
        const printedOnly = Boolean(text || diagnostics) && (type === "undefined" || type === "NoneType");
        const output = [printed, printedOnly ? "" : value].filter(Boolean).join("\n");
        resolve({ output, type: printedOnly || !type ? "Output" : type, error: false });
      });
      child.stdin.end(request.language === "go" ? undefined : request.code);
    });
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
