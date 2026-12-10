import { getPreferenceValues } from "@raycast/api";
import { z } from "zod";

export const API_BASE = "https://api.x.ai/v1";
const USER_AGENT = "Raycast-Grok/1.0";

export class GrokError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export const MISSING_AUTH = "Add an xAI API key in the extension preferences.";
const REJECTED_KEY = "xAI rejected the API key. Check it in the extension preferences.";

export function apiKey() {
  const { apiKey } = getPreferenceValues<Preferences>();
  const key = apiKey?.trim();
  if (!key) throw new GrokError(MISSING_AUTH);
  return key;
}

export function headers() {
  return { "User-Agent": USER_AGENT };
}

const ListedModel = z
  .object({
    id: z.string(),
    name: z.string().optional(),
    owned_by: z.string().optional(),
    context_length: z.number().optional(),
    context_window: z.number().optional(),
    max_context_length: z.number().optional(),
    api_backend: z.string().optional(),
    supports_reasoning_effort: z.boolean().optional(),
    reasoning_efforts: z.array(z.union([z.string(), z.object({ value: z.string() }).passthrough()])).optional(),
    aliases: z.array(z.string()).optional(),
  })
  .passthrough();

const ModelList = z.object({ data: z.array(ListedModel).optional(), models: z.array(ListedModel).optional() });

export type GrokModel = {
  id: string;
  title: string;
  description?: string;
  contextWindow?: number;
  tools: boolean;
  vision: boolean;
  reasoning: string[];
};

const EFFORTS = ["none", "low", "medium", "high", "xhigh"];
const NON_CHAT = /image|imagine|video|tts|stt|whisper|embed|audio|voice|realtime/i;

export async function loadModels(key: string): Promise<GrokModel[]> {
  const response = await fetch(`${API_BASE}/models`, {
    headers: { Authorization: `Bearer ${key}`, ...headers() },
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 401 || response.status === 403) throw new GrokError(REJECTED_KEY, response.status);
  if (!response.ok) {
    // The Console API reports a bad key as 400 invalid-argument rather than 401.
    const detail = await response.text().catch(() => "");
    if (/api key/i.test(detail)) throw new GrokError(REJECTED_KEY, 401);
    throw new GrokError(`Could not load Grok models (HTTP ${response.status}).`, response.status);
  }
  const list = ModelList.parse(await response.json());
  const seen = new Set<string>();
  return (list.data ?? list.models ?? [])
    .filter((model) => isChatModel(model))
    .filter((model) => !seen.has(model.id) && seen.add(model.id))
    .map((model) => ({
      id: model.id,
      title: titleFor(model),
      description: priceFor(model.id),
      contextWindow: model.context_length ?? model.context_window ?? model.max_context_length,
      tools: true,
      vision: /vision|grok-4|grok-2-vision/i.test(model.id),
      reasoning: effortsFor(model),
    }));
}

function isChatModel(model: z.infer<typeof ListedModel>) {
  if (NON_CHAT.test(model.id) || (model.owned_by && NON_CHAT.test(model.owned_by))) return false;
  const backend = model.api_backend?.toLowerCase();
  return !backend || backend === "responses" || backend === "chat" || backend === "language";
}

// Suffixed so these stand apart from Raycast's built-in Grok models in the model picker.
function titleFor(model: z.infer<typeof ListedModel>) {
  const name =
    model.name && model.name !== model.id
      ? model.name
      : model.id
          .replace(/^grok-/, "Grok ")
          .replace(/-/g, " ")
          .replace(/\b\w/g, (letter) => letter.toUpperCase());
  return `${name} (API)`;
}

function effortsFor(model: z.infer<typeof ListedModel>) {
  const listed = (model.reasoning_efforts ?? [])
    .map((entry) => (typeof entry === "string" ? entry : entry.value))
    .filter((effort) => EFFORTS.includes(effort));
  if (listed.length > 0) return listed;
  if (model.supports_reasoning_effort || /grok-4|reasoning/i.test(model.id)) return ["low", "medium", "high"];
  return [];
}

function priceFor(id: string) {
  if (id.startsWith("grok-4.7") || id.startsWith("grok-4-7")) return "$2.00 in · $6.00 out per 1M tokens";
  return undefined;
}

export function defaultEffort(efforts: string[]) {
  return efforts.includes("high") ? "high" : efforts[efforts.length - 1];
}
