// A small client for brello-mcp, the Model Context Protocol server inside Brello Super.app.
// It speaks JSON-RPC over the program's standard input and output, one message per line, and opens no socket.
// This file has no Raycast imports, so it can be exercised from plain Node.

import { spawn } from "node:child_process";

export interface SchemaProperty {
  type?: "string" | "number" | "integer" | "boolean" | "array";
  description?: string;
  enum?: string[];
  default?: string | number | boolean;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
}

export interface McpTool {
  name: string;
  title?: string;
  description: string;
  inputSchema: {
    properties?: Record<string, SchemaProperty>;
    required?: string[];
  };
}

export interface CallResult {
  content?: { type: string; text?: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

export type Arguments = Record<string, unknown>;

interface Session {
  /** Asks one thing and waits for the answer. */
  request<T>(method: string, params?: object, onProgress?: (fraction: number, message?: string) => void): Promise<T>;
  close(): void;
}

const CLIENT = { name: "Raycast", version: "1.0.0" };

/**
 * Starts brello-mcp, says hello, runs `work` with the open session, then ends the program.
 * `signal` stops the program early, for a form the person closed while a tool was running.
 * `requestTimeoutMs` ends the program when it says nothing for that long while a request waits (default: five minutes);
 * every message it sends, progress included, starts the wait again.
 */
export async function withServer<T>(
  binary: string,
  work: (session: Session) => Promise<T>,
  options: { args?: string[]; signal?: AbortSignal; startTimeoutMs?: number; requestTimeoutMs?: number } = {},
): Promise<T> {
  const child = spawn(binary, options.args ?? [], { stdio: ["pipe", "pipe", "pipe"] });
  const waiting = new Map<
    number,
    {
      resolve: (value: unknown) => void;
      reject: (error: Error) => void;
      progress?: (fraction: number, message?: string) => void;
    }
  >();
  let nextId = 1;
  let buffer = "";
  let stderr = "";
  let ended: Error | undefined;
  let quietLimit: number | undefined;
  let quietTimer: NodeJS.Timeout | undefined;

  const failAll = (error: Error) => {
    clearTimeout(quietTimer);
    ended = ended ?? error;
    for (const entry of waiting.values()) entry.reject(error);
    waiting.clear();
  };

  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    buffer += chunk;
    let newline = buffer.indexOf("\n");
    while (newline >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf("\n");
      if (!line) continue;
      let message: {
        id?: number;
        method?: string;
        params?: { progressToken?: number; progress?: number; total?: number; message?: string };
        result?: unknown;
        error?: { message?: string };
      };
      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }
      if (message.method === "notifications/progress" && message.params) {
        const entry = waiting.get(Number(message.params.progressToken));
        const total = message.params.total || 1;
        entry?.progress?.((message.params.progress ?? 0) / total, message.params.message);
        continue;
      }
      if (typeof message.id !== "number") continue;
      const entry = waiting.get(message.id);
      if (!entry) continue;
      waiting.delete(message.id);
      if (message.error) entry.reject(new Error(message.error.message ?? "Brello Super couldn't do that."));
      else entry.resolve(message.result);
    }
    watch();
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-2000);
  });
  child.stdin.on("error", (error) => failAll(new Error(stderr.trim() || error.message)));
  child.on("error", (error) => failAll(error));
  child.on("exit", (code) => {
    failAll(new Error(stderr.trim() || `Brello Super's tool program stopped (exit code ${code}).`));
  });

  const session: Session = {
    request<R>(method: string, params?: object, onProgress?: (fraction: number, message?: string) => void) {
      if (ended) return Promise.reject(ended);
      const id = nextId++;
      const body: Record<string, unknown> = { jsonrpc: "2.0", id, method };
      if (params) body.params = onProgress ? { ...params, _meta: { progressToken: id } } : params;
      return new Promise<R>((resolve, reject) => {
        waiting.set(id, { resolve: resolve as (value: unknown) => void, reject, progress: onProgress });
        child.stdin.write(JSON.stringify(body) + "\n");
        watch();
      });
    },
    close() {
      child.stdin.end();
      if (child.exitCode === null) child.kill();
    },
  };

  /** Starts the wait for the helper's next word again, while a request is waiting and after hello. */
  function watch() {
    clearTimeout(quietTimer);
    if (quietLimit === undefined || ended || waiting.size === 0) return;
    quietTimer = setTimeout(() => {
      failAll(new Error("Brello Super stopped answering. Try again, or open Brello Super and check it's working."));
      session.close();
    }, quietLimit);
  }

  const abort = () => {
    failAll(new Error("Stopped."));
    session.close();
  };
  options.signal?.addEventListener("abort", abort, { once: true });

  try {
    const hello = session.request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: CLIENT,
    });
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error("Brello Super didn't answer. Open Brello Super once, then try again.")),
        options.startTimeoutMs ?? 20000,
      );
    });
    try {
      await Promise.race([hello, timeout]);
    } finally {
      clearTimeout(timer);
    }
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
    quietLimit = options.requestTimeoutMs ?? 300000;
    return await work(session);
  } finally {
    clearTimeout(quietTimer);
    options.signal?.removeEventListener("abort", abort);
    session.close();
  }
}

/** Every tool brello-mcp offers now. */
export async function listTools(session: Session): Promise<McpTool[]> {
  const result = await session.request<{ tools: McpTool[] }>("tools/list", {});
  return result.tools ?? [];
}

/** Runs one tool. Progress is reported between 0 and 1. */
export function callTool(
  session: Session,
  name: string,
  args: Arguments,
  onProgress?: (fraction: number, message?: string) => void,
): Promise<CallResult> {
  return session.request<CallResult>("tools/call", { name, arguments: args }, onProgress);
}

/** The text of a result, as Brello Super wrote it. */
export function resultText(result: CallResult): string {
  return (result.content ?? [])
    .filter((part) => part.type === "text" && part.text)
    .map((part) => part.text)
    .join("\n\n")
    .trim();
}

/**
 * The words a tool answered with, to copy: a text tool's own result, or the text each item gave (Translate, Summarize and
 * Ask a Document give theirs per item since Brello Super 0.3.0).
 */
export function resultCopyText(result: CallResult): string {
  const own = result.structuredContent?.text;
  if (typeof own === "string") return own;
  const results = result.structuredContent?.results;
  if (!Array.isArray(results)) return "";
  return (results as { text?: unknown }[])
    .map((entry) => (typeof entry.text === "string" ? entry.text : ""))
    .filter(Boolean)
    .join("\n\n");
}

/** The files a tool made. */
export function resultFiles(result: CallResult): string[] {
  const results = result.structuredContent?.results;
  if (!Array.isArray(results)) return [];
  const paths: string[] = [];
  for (const entry of results as { outputs?: { path?: string }[] }[]) {
    for (const output of entry.outputs ?? []) if (output.path) paths.push(output.path);
  }
  return paths;
}

/** The folder the results were saved in, when there is one. */
export function resultFolder(result: CallResult): string | undefined {
  const folder = result.structuredContent?.folder;
  return typeof folder === "string" ? folder : undefined;
}
