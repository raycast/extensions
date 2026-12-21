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
  if (!xaiApiKey) throw new GrokApiError(MISSING_KEY)
  if (/[^!-~]/.test(xaiApiKey)) {
    throw new GrokApiError("Check the xAI API key in preferences. Use only visible ASCII characters without spaces.")
  }
  return xaiApiKey
}

// Fetch errors can contain the entire Authorization header. Never forward their message or cause.
export async function fetchXai(input: Parameters<typeof fetch>[0], init?: RequestInit) {
  try {
    return await fetch(input, { ...init, redirect: "error" })
  } catch {
    throw new GrokApiError("Could not reach xAI. Check your connection and try again.")
  }
}

export function headers() {
  return { "User-Agent": USER_AGENT }
}

type ListedModel = {
  id: string
  name?: string
  context_length?: number
  context_window?: number
  max_context_length?: number
  vision?: boolean
  reasoning?: GrokApiModel["reasoning"] | null
}

export type GrokApiModel = {
  id: string
  title: string
  description: string
  contextWindow?: number
  tools: boolean
  vision: boolean
  reasoning?: { options: string[]; default: string }
}

const EFFORTS = ["none", "low", "medium", "high", "xhigh"]

async function catalog(key: string, path: "language-models" | "models") {
  const response = await fetchXai(`${API_BASE}/${path}`, {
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
  try {
    return parseModels(await response.json())
  } catch {
    throw new GrokApiError("Could not read the model list from xAI.")
  }
}

export async function loadModels(key: string): Promise<GrokApiModel[]> {
  // As in Grok Models, the language catalog supplies modalities and the general catalog adds context lengths.
  const [models, all] = await Promise.all([catalog(key, "language-models"), catalog(key, "models").catch(() => [])])
  if (!models.length) throw new GrokApiError("No chat models are available for this API key.")
  const metadata = new Map(all.map((model) => [model.id, model]))
  const seen = new Set<string>()
  return models
    .filter((model) => !seen.has(model.id) && seen.add(model.id))
    .map((model) => ({
      id: model.id,
      title: titleFor(model),
      // Prices change. The README links to xAI's pricing page instead of copying a number here.
      description: "Billed per token by xAI",
      contextWindow:
        model.context_length ??
        metadata.get(model.id)?.context_length ??
        model.context_window ??
        model.max_context_length,
      tools: true,
      vision: model.vision ?? metadata.get(model.id)?.vision ?? false,
      reasoning: (model.reasoning === undefined ? metadata.get(model.id)?.reasoning : model.reasoning) ?? undefined,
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
    context_length: finite(value.context_length),
    context_window: finite(value.context_window),
    max_context_length: finite(value.max_context_length),
    vision: Array.isArray(value.input_modalities) ? value.input_modalities.includes("image") : undefined,
    // null explicitly disables reasoning; only missing metadata can fall back to the general catalog.
    reasoning: value.supports_reasoning_effort === false ? null : reasoningEffort(value.capabilities),
  }
}

function reasoningEffort(capabilities: unknown) {
  if (!isRecord(capabilities) || !Array.isArray(capabilities.reasoning_effort)) return
  const listed = capabilities.reasoning_effort
  const options = EFFORTS.filter((effort) => listed.includes(effort))
  const fallback = options[0]
  if (!fallback) return null
  const preferred = capabilities.default_reasoning_effort
  return { options, default: typeof preferred === "string" && options.includes(preferred) ? preferred : fallback }
}

function finite(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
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
