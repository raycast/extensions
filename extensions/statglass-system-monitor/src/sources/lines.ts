// Starts a child process and hands over its output line by line. Works in Raycast and Tinycast (Phase 0).
import * as cp from "child_process";
import type { Connection } from "./live";

export type LineHandlers = {
  line: (line: string) => void;
  /** Everything on stderr so far, for messages that need an answer while the process is still running. */
  note?: (stderr: string) => void;
  end: (code: number | null, stderr: string) => void;
};

/** Always an argument array, never a shell string. `input` is sent once at start: Tinycast cannot send more later. */
export function streamLines(file: string, args: string[], input: string | undefined, on: LineHandlers): Connection {
  let rest = "";
  let stderr = "";
  let ended = false;
  const end = (code: number | null) => {
    if (ended) return;
    ended = true;
    on.end(code, stderr.trim());
  };
  let child: cp.ChildProcess;
  try {
    child = cp.spawn(file, args, { stdio: "pipe" });
  } catch (e) {
    stderr = String(e);
    setTimeout(() => end(null), 0);
    return { stop: () => void (ended = true) };
  }
  // Decoded by the stream, so a character split across two chunks survives.
  child.stdout?.setEncoding?.("utf8");
  child.stdout?.on("data", (d) => {
    if (ended) return;
    rest += String(d);
    const lines = rest.split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) if (!ended) on.line(line);
  });
  child.stderr?.on("data", (d) => {
    stderr = (stderr + String(d)).slice(-4000);
    if (!ended) on.note?.(stderr.trim());
  });
  child.on("error", (e) => {
    stderr += String(e);
    end(null);
  });
  child.on("close", end);
  child.stdin?.on("error", () => undefined);
  if (input !== undefined) child.stdin?.write(input);
  child.stdin?.end();
  return {
    stop: () => {
      ended = true;
      try {
        child.kill();
      } catch {
        /* already gone */
      }
    },
  };
}

export type Output = { code: number | null; stdout: string; stderr: string; timedOut: boolean };

/** Runs something to its end with text as input, for single jobs such as ending a process on another machine. */
export function runWithInput(file: string, args: string[], input: string, timeoutMs: number): Promise<Output> {
  return new Promise((resolve) => {
    const lines: string[] = [];
    let stderr = "";
    const finish = (code: number | null, timedOut: boolean) => {
      clearTimeout(timer);
      resolve({ code, stdout: lines.join("\n"), stderr, timedOut });
    };
    const job = streamLines(file, args, input, {
      line: (l) => void lines.push(l),
      note: (text) => void (stderr = text),
      end: (code, text) => {
        stderr = text;
        finish(code, false);
      },
    });
    const timer = setTimeout(() => {
      job.stop();
      finish(null, true);
    }, timeoutMs);
  });
}
