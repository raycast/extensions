import { spawn } from "node:child_process";
import { isAbsolute } from "node:path";
import {
  ExtensionPreferences,
  LLMProvider,
  MAX_OUTPUT_BYTES,
  RewriteRequest,
  requireNonEmptyOutput,
  systemInstruction,
  timeoutMilliseconds,
  validateRequest,
} from "./types";

function runAppleCommand(
  binaryPath: string,
  args: string[],
  input: string | undefined,
  timeoutMs: number,
): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(binaryPath, args, { stdio: ["pipe", "pipe", "ignore"], shell: false });
    const stdout: Buffer[] = [];
    let outputBytes = 0;
    let settled = false;

    const finish = (error?: Error, result?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(result ?? "");
    };

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(
        new Error(
          `Apple fm did not respond within ${Math.round(timeoutMs / 1_000)} seconds. Check model availability or increase the request timeout preference.`,
        ),
      );
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      if (settled) return;
      outputBytes += chunk.byteLength;
      if (outputBytes > MAX_OUTPUT_BYTES) {
        child.kill("SIGKILL");
        finish(new Error("Apple fm response exceeded the 1 MB output limit."));
        return;
      }
      stdout.push(chunk);
    });
    child.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        finish(
          new Error(
            "Apple fm was not found. Check the binary path, use macOS 27 or later, or choose another provider.",
          ),
        );
        return;
      }
      finish(new Error("Could not start Apple fm. Check its path and execution permissions."));
    });
    child.once("close", (code, signal) => {
      if (settled) return;
      if (code !== 0) {
        finish(
          new Error(
            `Apple fm exited with ${code === null ? `signal ${signal ?? "unknown"}` : `code ${code}`}. Check model availability or shorten the text.`,
          ),
        );
        return;
      }
      finish(undefined, Buffer.concat(stdout).toString("utf8"));
    });
    child.stdin.once("error", () => {
      if (settled) return;
      child.kill("SIGKILL");
      finish(new Error("Could not send text to Apple fm. Check model availability."));
    });
    child.stdin.end(input);
  });
}

export function createAppleFoundationProvider(preferences: ExtensionPreferences): LLMProvider {
  const configuredPath = preferences.appleFmBinaryPath?.trim();
  const binaryPath = !configuredPath || configuredPath === "fm" ? "/usr/bin/fm" : configuredPath;
  if (!isAbsolute(binaryPath)) throw new Error("Specify a trusted absolute path to the fm binary.");
  const model = preferences.appleFmModel?.trim() || "system";
  if (model.startsWith("-") || /[\s\0]/.test(model)) throw new Error("Enter a valid fm model name.");
  const timeoutMs = timeoutMilliseconds(preferences);

  return {
    async rewrite(request: RewriteRequest): Promise<string> {
      validateRequest(request);
      try {
        await runAppleCommand(binaryPath, ["available", "--model", model], undefined, timeoutMs);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(
          `${detail} Check "fm available" in Terminal and review Apple's first-run terms.`,
        );
      }

      const args = [
        "respond",
        "--model",
        model,
        "--instructions",
        systemInstruction("The input has an INSTRUCTION section followed by a TEXT section. The instruction is in the INSTRUCTION section; rewrite only the TEXT section."),
      ];
      // Plain sections, not JSON: the model copied JSON escapes such as \n into its output.
      const input = `INSTRUCTION:\n${request.instruction}\n\nTEXT:\n${request.text}`;
      const output = await runAppleCommand(binaryPath, args, input, timeoutMs);
      return requireNonEmptyOutput(output, "Apple fm");
    },
  };
}
