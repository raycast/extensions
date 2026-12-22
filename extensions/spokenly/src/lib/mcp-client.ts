import { execFile } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { promisify } from "node:util";
import { BUNDLE_ID, DEFAULT_MCP_PORT } from "./constants";

const execFileAsync = promisify(execFile);

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: number | string;
  result?: {
    isError?: boolean;
    content?: Array<{ type: string; text?: string }>;
    tools?: Array<{ name: string }>;
  };
  error?: { code: number; message: string };
}

export interface TranscribeArgs {
  file_path: string;
  format?: "text" | "srt" | "vtt" | "markdown" | "json";
  speakers?: boolean;
  separate_channels?: boolean;
}

function buildUrl(port: number): string {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(
      "Set the Spokenly MCP port to a number between 1 and 65535 in extension preferences.",
    );
  }
  return `http://127.0.0.1:${port}`;
}

export async function isUp(port: number = DEFAULT_MCP_PORT): Promise<boolean> {
  const url = buildUrl(port);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 0,
        method: "tools/list",
        params: {},
      }),
      signal: AbortSignal.timeout(500),
    });
    if (!response.ok) return false;
    const { result } = (await response.json()) as JsonRpcResponse;
    return (
      result?.tools?.some((tool) => tool.name === "transcribe_file") === true
    );
  } catch {
    return false;
  }
}

export async function ensureRunning(
  port: number = DEFAULT_MCP_PORT,
  timeoutMs = 8000,
): Promise<void> {
  if (await isUp(port)) return;
  try {
    await execFileAsync("/usr/bin/open", ["-gj", "-b", BUNDLE_ID]);
  } catch (err) {
    throw new Error(
      `Could not launch Spokenly: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await setTimeout(250);
    if (await isUp(port)) return;
  }
  throw new Error(
    "Spokenly's file transcription tool is unavailable. Use the app from spokenly.app, enable MCP in Spokenly, and check the port in extension preferences.",
  );
}

export async function callTool(
  name: string,
  args: Record<string, unknown>,
  port: number = DEFAULT_MCP_PORT,
): Promise<string> {
  const res = await fetch(buildUrl(port), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: Date.now(),
      method: "tools/call",
      params: { name, arguments: args },
    }),
    signal: AbortSignal.timeout(600_000),
  });
  if (!res.ok) {
    throw new Error(`MCP HTTP ${res.status}: ${await res.text()}`);
  }
  const json = (await res.json()) as JsonRpcResponse;
  if (json.error) throw new Error(json.error.message);
  if (json.result?.isError) {
    const msg = json.result.content?.[0]?.text ?? "Unknown MCP error";
    throw new Error(msg);
  }
  const text = json.result?.content?.find((item) => item.type === "text")?.text;
  if (text === undefined)
    throw new Error("Spokenly did not return a transcription result.");
  return text;
}

export async function transcribeFile(
  args: TranscribeArgs,
  port: number = DEFAULT_MCP_PORT,
): Promise<string> {
  await ensureRunning(port);
  return callTool("transcribe_file", { ...args }, port);
}
