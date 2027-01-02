import { OAuth } from "@raycast/api";
import { OAuthService } from "@raycast/utils";

const BASE = "https://codegen-backend.sprites.ai";
const MCP_URL = "https://mcp.sprites.ai/mcp";
// Public PKCE client registered for Raycast's web redirect. Not a secret.
const CLIENT_ID = "dcr_5f6d5791e1791498a2f966aaa867555c";

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Sprites AI",
  providerIcon: "extension-icon.png",
  providerId: "sprites-ai",
  description: "Connect your Sprites AI account",
});

export const sprites = new OAuthService({
  client,
  clientId: CLIENT_ID,
  scope: "sprites.read sprites.write",
  authorizeUrl: `${BASE}/oauth/authorize`,
  tokenUrl: `${BASE}/oauth/token`,
  refreshTokenUrl: `${BASE}/oauth/token`,
  bodyEncoding: "url-encoded",
});

export const CHANNELS = [
  { value: "unknown", title: "Let Sprites decide" },
  { value: "google_ads", title: "Google Ads" },
  { value: "meta_ads", title: "Meta Ads" },
  { value: "linkedin_ads", title: "LinkedIn Ads" },
  { value: "tiktok_ads", title: "TikTok Ads" },
  { value: "reddit_ads", title: "Reddit Ads" },
  { value: "microsoft_ads", title: "Microsoft Ads" },
  { value: "seo_web", title: "SEO and website" },
  { value: "social", title: "Social" },
  { value: "shopify", title: "Shopify" },
  { value: "gbp", title: "Google Business Profile" },
  { value: "all", title: "All channels" },
];

export const INTENTS = ["analyze", "optimize", "research", "creative", "launch", "change", "schedule", "other"];

export interface TaskResult {
  taskId?: string;
  status?: string;
  summary: string;
  link?: string;
}

interface ToolContent {
  type?: string;
  text?: string;
}

interface ToolResult {
  content?: ToolContent[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

interface RpcMessage {
  result?: ToolResult;
  error?: { message?: string };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Streamable HTTP answers with JSON or an SSE stream; take the last JSON-RPC message either way.
function parseBody(raw: string): RpcMessage {
  const text = raw.trim();
  if (text.startsWith("{")) return JSON.parse(text) as RpcMessage;
  const data = text
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);
  if (data.length === 0) throw new Error("Sprites returned an empty response.");
  return JSON.parse(data[data.length - 1]) as RpcMessage;
}

const textOf = (result: ToolResult): string =>
  (result.content ?? [])
    .filter((c) => c.type === "text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("\n");

const pick = (obj: Record<string, unknown>, keys: string[]): string | undefined => {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "string" && value) return value;
    if (typeof value === "number") return String(value);
  }
  return undefined;
};

export async function callTool(name: string, args: Record<string, unknown>): Promise<TaskResult> {
  const token = await sprites.authorize();
  const response = await fetch(MCP_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const raw = await response.text();
  if (!response.ok) throw new Error(`Sprites returned HTTP ${response.status}: ${raw.slice(0, 200)}`);

  const message = parseBody(raw);
  if (message.error) throw new Error(message.error.message ?? "Sprites returned an error.");
  const result = message.result ?? {};
  const text = textOf(result);
  if (result.isError) throw new Error(text || "Sprites could not complete the request.");

  const structured: Record<string, unknown> = isRecord(result.structuredContent) ? result.structuredContent : {};
  // Task tools nest the run under `run`; account and research tools answer flat.
  const data: Record<string, unknown> = isRecord(structured.run) ? structured.run : structured;
  const taskId =
    pick(data, ["runId", "run_id", "taskId", "task_id"]) ?? text.match(/\b[Tt]ask ([A-Za-z0-9_-]{6,})/)?.[1];
  const status = pick(data, ["status", "state"]);
  const report = pick(data, ["response", "summary", "result", "answer"]);
  return {
    taskId,
    status,
    summary: report ?? readable(text, status),
    link: pick(data, ["url", "link", "threadUrl", "resultUrl"]) ?? text.match(/https?:\/\/[^\s)"'>\]]+/)?.[0],
  };
}

// The MCP text reply ends with guidance for the calling model; a person only needs the report.
const MODEL_GUIDANCE =
  /\s(Reply in one|Show the user|Tell the user|Say so plainly|If the user asks|Do not (say|claim|poll|state))[\s\S]*$/;

function readable(text: string, status?: string): string {
  const trimmed = text.replace(MODEL_GUIDANCE, "").trim();
  if (trimmed) return trimmed;
  return status === "running"
    ? "Sprites is working on it. Use Find Task Status with the task ID to get the report."
    : "Sprites accepted the request.";
}
