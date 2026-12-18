// xAI API-key access for Raycast AI. Subscription commands do not use this key.
// No Raycast imports beyond preferences, so the request shape can be checked on its own.

import { getPreferenceValues } from "@raycast/api"

export const API_BASE = "https://api.x.ai/v1"
const USER_AGENT = "Raycast-Grokcast/1.0"

export class GrokApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = "GrokApiError"
    this.status = status
  }
}

export const MISSING_KEY = "Add an xAI API key in the extension preferences. Subscription commands do not use this key."
const REJECTED_KEY = "xAI rejected the API key. Check it in the extension preferences."

export function apiKey() {
  const { xaiApiKey } = getPreferenceValues<Preferences>()
  const key = xaiApiKey?.trim()
  if (!key) throw new GrokApiError(MISSING_KEY)
  return key
}

export function headers() {
  return { "User-Agent": USER_AGENT }
}

type ListedModel = {
  id: string
  name?: string
  owned_by?: string
  context_length?: number
  context_window?: number
  max_context_length?: number
  api_backend?: string
  supports_reasoning_effort?: boolean
  reasoning_efforts?: Array<string | { value?: string }>
}

export type GrokApiModel = {
  id: string
  title: string
  description: string
  contextWindow?: number
  tools: boolean
  vision: boolean
  reasoning: string[]
}

const EFFORTS = ["none", "low", "medium", "high", "xhigh"]
const NON_CHAT = /image|imagine|video|tts|stt|whisper|embed|audio|voice|realtime/i

export async function loadModels(key: string): Promise<GrokApiModel[]> {
  const response = await fetch(`${API_BASE}/models`, {
    headers: { Authorization: `Bearer ${key}`, ...headers() },
    signal: AbortSignal.timeout(15_000),
  })
  if (response.status === 401 || response.status === 403) throw new GrokApiError(REJECTED_KEY, response.status)
  if (!response.ok) {
    // The Console API reports a bad key as 400 invalid-argument rather than 401.
    const detail = await response.text().catch(() => "")
    if (/api key/i.test(detail)) throw new GrokApiError(REJECTED_KEY, 401)
    throw new GrokApiError(`Could not load Grok models (HTTP ${response.status}).`, response.status)
  }
  const models = parseModels(await response.json())
  const seen = new Set<string>()
  return models
    .filter((model) => isChatModel(model))
    .filter((model) => !seen.has(model.id) && seen.add(model.id))
    .map((model) => ({
      id: model.id,
      title: titleFor(model),
      // Prices change. The README links to xAI's pricing page instead of copying a number here.
      description: "Billed per token by xAI",
      contextWindow: model.context_length ?? model.context_window ?? model.max_context_length,
      tools: true,
      vision: /vision|grok-4|grok-2-vision/i.test(model.id),
      reasoning: effortsFor(model),
    }))
}

function parseModels(payload: unknown): ListedModel[] {
  if (!isRecord(payload)) return []
  const listed = Array.isArray(payload.data) ? payload.data : Array.isArray(payload.models) ? payload.models : []
  return listed.flatMap((entry) => {
    const model = listedModel(entry)
    return model ? [model] : []
  })
}

function listedModel(value: unknown): ListedModel | undefined {
  if (!isRecord(value) || typeof value.id !== "string" || value.id.length === 0) return undefined
  return {
    id: value.id,
    name: typeof value.name === "string" ? value.name : undefined,
    owned_by: typeof value.owned_by === "string" ? value.owned_by : undefined,
    context_length: finite(value.context_length),
    context_window: finite(value.context_window),
    max_context_length: finite(value.max_context_length),
    api_backend: typeof value.api_backend === "string" ? value.api_backend : undefined,
    supports_reasoning_effort:
      typeof value.supports_reasoning_effort === "boolean" ? value.supports_reasoning_effort : undefined,
    reasoning_efforts: reasoningEfforts(value.reasoning_efforts),
  }
}

function reasoningEfforts(value: unknown): ListedModel["reasoning_efforts"] {
  if (!Array.isArray(value)) return undefined
  const efforts: Array<string | { value: string }> = []
  for (const entry of value) {
    if (typeof entry === "string") efforts.push(entry)
    else if (isRecord(entry) && typeof entry.value === "string") efforts.push({ value: entry.value })
  }
  return efforts
}

function finite(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function isChatModel(model: ListedModel) {
  if (NON_CHAT.test(model.id) || (model.owned_by && NON_CHAT.test(model.owned_by))) return false
  const backend = model.api_backend?.toLowerCase()
  return !backend || backend === "responses" || backend === "chat" || backend === "language"
}

// Suffixed so these stand apart from Raycast's built-in Grok models in the model picker.
function titleFor(model: ListedModel) {
  const name =
    model.name && model.name !== model.id
      ? model.name
      : model.id
          .replace(/^grok-/, "Grok ")
          .replace(/-/g, " ")
          .replace(/\b\w/g, (letter) => letter.toUpperCase())
  return `${name} (API)`
}

function effortsFor(model: ListedModel) {
  // An explicit false means the model does not accept a reasoning effort, even if the id looks like it might.
  if (model.supports_reasoning_effort === false) return []
  return (model.reasoning_efforts ?? [])
    .map((entry) => (typeof entry === "string" ? entry : entry.value))
    .filter((effort): effort is string => effort !== undefined && EFFORTS.includes(effort))
}

export function defaultEffort(efforts: readonly string[]) {
  if (efforts.includes("high")) return "high"
  return efforts.at(-1) ?? "high"
}
