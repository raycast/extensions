export const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";
export const COMPANION_MCP_REPO_URL =
  "https://github.com/talkingape/llm-cost-router-mcp";
export const DEFAULT_PAYHIP_CHECKOUT_URL = "https://payhip.com/b/AgDFy";
export const DEFAULT_X402_RECIPIENT =
  "0x13523bEBaf8d054beB8470911F5A6d5275E7E60a";
export const XLAYER_NETWORK = "xlayer-mainnet";
export const XLAYER_CHAIN_ID = "eip155:196";
export const XLAYER_USDC_CONTRACT =
  "0x74b7f16337b8972027f6196a17a631ac6de26d22";
export const BASE_NETWORK = "base-mainnet";
export const BASE_CHAIN_ID = "eip155:8453";
export const BASE_USDC_CONTRACT = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const X402_AMOUNT_USDC = "0.01";

export interface X402AcceptOption {
  scheme: "exact";
  network: string;
  chainId: string;
  currency: "USDC";
  asset: string;
  amount_usdc: string;
  maxAmountRequired: string;
  payTo: string;
  maxTimeoutSeconds: number;
  description: string;
}

export type GatewayType = "sub2api" | "new-api" | "litellm" | "custom";

export interface GatewayProbeOptions {
  baseUrl: string;
  apiKey?: string;
  gatewayType?: GatewayType;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface GatewayModelItem {
  id: string;
  ownedBy?: string;
  created?: number;
}

export interface GatewayProbeResult {
  ok: boolean;
  gatewayType: GatewayType;
  endpoint: string;
  statusCode: number | null;
  latencyMs: number;
  authConfigured: boolean;
  modelCount: number;
  models: GatewayModelItem[];
  error: string | null;
  checkedAtIso: string;
}

export interface CatalogModel {
  id: string;
  baseId: string;
  name: string;
  contextLength: number;
  promptUsdPerM: number;
  completionUsdPerM: number;
  isFree: boolean;
  isBatch: boolean;
  isTextOutput: boolean;
}

export interface RouteOptions {
  baselineModel: string;
  inputTokens?: number;
  outputTokens?: number;
  minContext?: number;
  allowFree?: boolean;
  allowBatch?: boolean;
  topAlternatives?: number;
}

export interface RouteAlternative {
  id: string;
  name: string;
  contextLength: number;
  isFree: boolean;
  isBatch: boolean;
  callUsd: number;
  per1kCallsUsd: number;
  savingPer1kCallsUsd: number;
  discountPct: number;
}

export interface RouteRecommendationFound {
  baselineModel: string;
  baselineFound: true;
  resolvedFromInput: true;
  error: null;
  baselineCallUsd: number;
  baselinePer1kCallsUsd: number;
  recommendedModel: string;
  recommendedIsFree: boolean;
  recommendedCallUsd: number;
  recommendedPer1kCallsUsd: number;
  savingPerCallUsd: number;
  savingPer1kCallsUsd: number;
  discountPct: number;
  cheapestPaidModel: string | null;
  cheapestPaidPer1kCallsUsd: number | null;
  alternatives: RouteAlternative[];
  fallbackChain: string[];
}

export interface RouteRecommendationNotFound {
  baselineModel: string;
  baselineFound: false;
  resolvedFromInput: false;
  error: string;
  baselineCallUsd: 0;
  baselinePer1kCallsUsd: 0;
  recommendedModel: null;
  recommendedIsFree: false;
  recommendedCallUsd: null;
  recommendedPer1kCallsUsd: null;
  savingPerCallUsd: 0;
  savingPer1kCallsUsd: 0;
  discountPct: 0;
  cheapestPaidModel: null;
  cheapestPaidPer1kCallsUsd: null;
  alternatives: [];
  fallbackChain: [];
}

export type RouteRecommendation =
  RouteRecommendationFound | RouteRecommendationNotFound;

export interface McpConfigOptions {
  serverScriptPath?: string;
  licenseKey?: string;
  payhipCheckoutUrl?: string;
  x402Recipient?: string;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function normalizeModelsEndpoint(baseUrl: string): string {
  const raw = (baseUrl ?? "").trim();
  if (!raw) {
    throw new Error("Gateway Base URL is required.");
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Invalid Gateway Base URL: ${raw}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Gateway Base URL must start with http:// or https://");
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  if (cleanPath.endsWith("/v1/models")) {
    parsed.pathname = cleanPath;
  } else if (cleanPath.endsWith("/v1")) {
    parsed.pathname = `${cleanPath}/models`;
  } else {
    parsed.pathname = `${cleanPath}/v1/models`;
  }
  parsed.search = "";
  parsed.hash = "";
  return parsed.toString();
}

export async function probeOpenAiGateway(
  options: GatewayProbeOptions,
): Promise<GatewayProbeResult> {
  const gatewayType: GatewayType = options.gatewayType ?? "sub2api";
  const authConfigured = Boolean(
    options.apiKey && options.apiKey.trim().length > 0,
  );
  let endpoint: string;
  try {
    endpoint = normalizeModelsEndpoint(options.baseUrl);
  } catch (err) {
    return {
      ok: false,
      gatewayType,
      endpoint: options.baseUrl,
      statusCode: null,
      latencyMs: 0,
      authConfigured,
      modelCount: 0,
      models: [],
      error: err instanceof Error ? err.message : String(err),
      checkedAtIso: new Date().toISOString(),
    };
  }

  const controller = new AbortController();
  const timeoutMs = Math.max(500, options.timeoutMs ?? 6000);
  let timedOut = false;
  const onCallerAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener("abort", onCallerAbort, { once: true });
    }
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "AI-Gateway-Pulse-Raycast/0.1.0",
  };
  if (authConfigured && options.apiKey) {
    headers.Authorization = `Bearer ${options.apiKey.trim()}`;
  }

  const startedAt = performance.now();
  try {
    const resp = await fetch(endpoint, {
      method: "GET",
      headers,
      signal: controller.signal,
    });
    const latencyMs = roundTo(performance.now() - startedAt, 2);
    if (!resp.ok) {
      return {
        ok: false,
        gatewayType,
        endpoint,
        statusCode: resp.status,
        latencyMs,
        authConfigured,
        modelCount: 0,
        models: [],
        error: `HTTP ${resp.status}: ${resp.statusText || "Request failed"}`,
        checkedAtIso: new Date().toISOString(),
      };
    }

    const body = (await resp.json()) as { data?: unknown };
    const rawList = Array.isArray(body?.data) ? body.data : [];
    const models: GatewayModelItem[] = [];
    for (const item of rawList) {
      if (
        item &&
        typeof item === "object" &&
        "id" in item &&
        typeof item.id === "string" &&
        item.id.trim()
      ) {
        const rec = item as {
          id: string;
          owned_by?: unknown;
          created?: unknown;
        };
        models.push({
          id: rec.id.trim(),
          ownedBy: typeof rec.owned_by === "string" ? rec.owned_by : undefined,
          created: typeof rec.created === "number" ? rec.created : undefined,
        });
      }
    }
    models.sort((a, b) => a.id.localeCompare(b.id));

    return {
      ok: true,
      gatewayType,
      endpoint,
      statusCode: resp.status,
      latencyMs,
      authConfigured,
      modelCount: models.length,
      models,
      error: null,
      checkedAtIso: new Date().toISOString(),
    };
  } catch (err) {
    const latencyMs = roundTo(performance.now() - startedAt, 2);
    const message =
      err instanceof Error && err.name === "AbortError"
        ? timedOut
          ? `Timed out after ${timeoutMs}ms`
          : "Request cancelled"
        : err instanceof Error
          ? err.message
          : String(err);
    return {
      ok: false,
      gatewayType,
      endpoint,
      statusCode: null,
      latencyMs,
      authConfigured,
      modelCount: 0,
      models: [],
      error: message,
      checkedAtIso: new Date().toISOString(),
    };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onCallerAbort);
  }
}

function parseNonNegativePrice(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 ? raw : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

export function parseOpenRouterCatalog(rawItems: unknown[]): CatalogModel[] {
  const entries: CatalogModel[] = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") {
      continue;
    }
    const item = raw as Record<string, unknown>;
    const id = typeof item.id === "string" ? item.id.trim() : "";
    if (!id) {
      continue;
    }
    if (!item.pricing || typeof item.pricing !== "object") {
      continue;
    }
    const pricing = item.pricing as Record<string, unknown>;
    const promptPerTok = parseNonNegativePrice(pricing.prompt);
    const compPerTok = parseNonNegativePrice(pricing.completion);
    if (promptPerTok === null || compPerTok === null) {
      continue;
    }
    const promptUsdPerM = roundTo(promptPerTok * 1_000_000, 6);
    const completionUsdPerM = roundTo(compPerTok * 1_000_000, 6);
    const contextLength = Math.max(
      0,
      Math.trunc(Number(item.context_length ?? 0) || 0),
    );
    const colonIdx = id.indexOf(":");
    const baseId = colonIdx >= 0 ? id.slice(0, colonIdx) : id;
    const variant = colonIdx >= 0 ? id.slice(colonIdx + 1) : "";
    const arch =
      item.architecture && typeof item.architecture === "object"
        ? (item.architecture as Record<string, unknown>)
        : {};
    const outMods = Array.isArray(arch.output_modalities)
      ? arch.output_modalities
      : ["text"];
    const isTextOutput = outMods.length === 1 && outMods[0] === "text";

    entries.push({
      id,
      baseId,
      name:
        typeof item.name === "string" && item.name.trim()
          ? item.name.trim()
          : id,
      contextLength,
      promptUsdPerM,
      completionUsdPerM,
      isFree: promptUsdPerM === 0 && completionUsdPerM === 0,
      isBatch: variant === "batch",
      isTextOutput,
    });
  }
  return entries;
}

export async function fetchOpenRouterCatalog(
  signal?: AbortSignal,
): Promise<CatalogModel[]> {
  const resp = await fetch(OPENROUTER_MODELS_URL, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "User-Agent": "AI-Gateway-Pulse-Raycast/0.1.0",
    },
    signal,
  });
  if (!resp.ok) {
    throw new Error(`OpenRouter catalog request failed: HTTP ${resp.status}`);
  }
  const payload = (await resp.json()) as { data?: unknown };
  const rawList = Array.isArray(payload?.data) ? payload.data : [];
  return parseOpenRouterCatalog(rawList);
}

export function callCostUsd(
  model: CatalogModel,
  inputTokens: number,
  outputTokens: number,
): number {
  return (
    (inputTokens / 1_000_000) * model.promptUsdPerM +
    (outputTokens / 1_000_000) * model.completionUsdPerM
  );
}

export function findFreeHighContextModels(
  models: CatalogModel[],
  minContext = 128000,
  keyword = "",
  limit = 20,
): CatalogModel[] {
  const kw = keyword.trim().toLowerCase();
  return models
    .filter(
      (m) =>
        m.isFree &&
        m.isTextOutput &&
        m.contextLength >= minContext &&
        (!kw ||
          m.id.toLowerCase().includes(kw) ||
          m.name.toLowerCase().includes(kw)),
    )
    .sort(
      (a, b) => b.contextLength - a.contextLength || b.id.localeCompare(a.id),
    )
    .slice(0, Math.max(1, limit));
}

export function recommendCostOptimalRoute(
  models: CatalogModel[],
  options: RouteOptions,
): RouteRecommendation {
  const inputTokens = Math.max(0, options.inputTokens ?? 8000);
  const outputTokens = Math.max(0, options.outputTokens ?? 2000);
  const minContext = Math.max(0, options.minContext ?? 64000);
  const allowFree = options.allowFree ?? true;
  const allowBatch = options.allowBatch ?? false;
  const topAlternatives = Math.max(1, options.topAlternatives ?? 5);

  if (models.length === 0) {
    throw new Error(
      "OpenRouter catalog is empty; unable to compute route recommendation.",
    );
  }

  const rawBaseline = options.baselineModel.trim();
  const query = rawBaseline.toLowerCase();
  const baseline = query
    ? (models.find((m) => m.id.toLowerCase() === query) ??
      models.find(
        (m) => !m.isBatch && !m.isFree && m.baseId.toLowerCase() === query,
      ))
    : undefined;

  if (!baseline) {
    return {
      baselineModel: rawBaseline,
      baselineFound: false,
      resolvedFromInput: false,
      error: rawBaseline
        ? `Baseline model "${rawBaseline}" was not found in the OpenRouter catalog.`
        : "No baseline model configured.",
      baselineCallUsd: 0,
      baselinePer1kCallsUsd: 0,
      recommendedModel: null,
      recommendedIsFree: false,
      recommendedCallUsd: null,
      recommendedPer1kCallsUsd: null,
      savingPerCallUsd: 0,
      savingPer1kCallsUsd: 0,
      discountPct: 0,
      cheapestPaidModel: null,
      cheapestPaidPer1kCallsUsd: null,
      alternatives: [],
      fallbackChain: [],
    };
  }
  const resolvedFromInput = true;

  const baseCost = callCostUsd(baseline, inputTokens, outputTokens);
  const candidates: Array<{ cost: number; model: CatalogModel }> = [];

  for (const m of models) {
    if (
      m.id === baseline.id ||
      !m.isTextOutput ||
      m.contextLength < minContext
    ) {
      continue;
    }
    if (m.isFree && !allowFree) {
      continue;
    }
    if (m.isBatch && !allowBatch) {
      continue;
    }
    const cost = callCostUsd(m, inputTokens, outputTokens);
    if (cost < baseCost) {
      candidates.push({ cost, model: m });
    }
  }

  candidates.sort(
    (a, b) =>
      a.cost - b.cost ||
      b.model.contextLength - a.model.contextLength ||
      a.model.id.localeCompare(b.model.id),
  );

  if (candidates.length === 0) {
    return {
      baselineModel: baseline.id,
      baselineFound: true,
      resolvedFromInput,
      error: null,
      baselineCallUsd: roundTo(baseCost, 6),
      baselinePer1kCallsUsd: roundTo(baseCost * 1000, 4),
      recommendedModel: baseline.id,
      recommendedIsFree: baseline.isFree,
      recommendedCallUsd: roundTo(baseCost, 6),
      recommendedPer1kCallsUsd: roundTo(baseCost * 1000, 4),
      savingPerCallUsd: 0,
      savingPer1kCallsUsd: 0,
      discountPct: 0,
      cheapestPaidModel: null,
      cheapestPaidPer1kCallsUsd: null,
      alternatives: [],
      fallbackChain: [baseline.id],
    };
  }

  const best = candidates[0];
  const paidCandidates = candidates.filter((item) => !item.model.isFree);
  const savingCall = baseCost - best.cost;
  const discountPct =
    baseCost > 0 ? roundTo((savingCall / baseCost) * 100, 2) : 0;

  const alternatives: RouteAlternative[] = candidates
    .slice(0, topAlternatives)
    .map(({ cost, model }) => {
      const diff = baseCost - cost;
      return {
        id: model.id,
        name: model.name,
        contextLength: model.contextLength,
        isFree: model.isFree,
        isBatch: model.isBatch,
        callUsd: roundTo(cost, 6),
        per1kCallsUsd: roundTo(cost * 1000, 4),
        savingPer1kCallsUsd: roundTo(diff * 1000, 4),
        discountPct: baseCost > 0 ? roundTo((diff / baseCost) * 100, 2) : 0,
      };
    });

  const fallbackChain = [best.model.id];
  if (
    paidCandidates.length > 0 &&
    paidCandidates[0].model.id !== best.model.id
  ) {
    fallbackChain.push(paidCandidates[0].model.id);
  }
  fallbackChain.push(baseline.id);

  return {
    baselineModel: baseline.id,
    baselineFound: true,
    resolvedFromInput,
    error: null,
    baselineCallUsd: roundTo(baseCost, 6),
    baselinePer1kCallsUsd: roundTo(baseCost * 1000, 4),
    recommendedModel: best.model.id,
    recommendedIsFree: best.model.isFree,
    recommendedCallUsd: roundTo(best.cost, 6),
    recommendedPer1kCallsUsd: roundTo(best.cost * 1000, 4),
    savingPerCallUsd: roundTo(savingCall, 6),
    savingPer1kCallsUsd: roundTo(savingCall * 1000, 4),
    discountPct,
    cheapestPaidModel:
      paidCandidates.length > 0 ? paidCandidates[0].model.id : null,
    cheapestPaidPer1kCallsUsd:
      paidCandidates.length > 0
        ? roundTo(paidCandidates[0].cost * 1000, 4)
        : null,
    alternatives,
    fallbackChain,
  };
}

export function buildX402Accepts(
  payTo = DEFAULT_X402_RECIPIENT,
  amountUsdc = X402_AMOUNT_USDC,
): X402AcceptOption[] {
  const maxAmountRequired = String(Math.round(Number(amountUsdc) * 1_000_000));
  return [
    {
      scheme: "exact",
      network: XLAYER_NETWORK,
      chainId: XLAYER_CHAIN_ID,
      currency: "USDC",
      asset: XLAYER_USDC_CONTRACT,
      amount_usdc: amountUsdc,
      maxAmountRequired,
      payTo,
      maxTimeoutSeconds: 300,
      description: "Primary: OKX X Layer Mainnet Native USDC",
    },
    {
      scheme: "exact",
      network: BASE_NETWORK,
      chainId: BASE_CHAIN_ID,
      currency: "USDC",
      asset: BASE_USDC_CONTRACT,
      amount_usdc: amountUsdc,
      maxAmountRequired,
      payTo,
      maxTimeoutSeconds: 300,
      description: "Fallback: Base Mainnet Native USDC",
    },
  ];
}

export function buildMcpClientConfigJson(
  options: McpConfigOptions = {},
): string {
  const scriptPath =
    options.serverScriptPath ?? "/path/to/llm-cost-router-mcp/mcp_server.py";
  const config = {
    mcpServers: {
      "llm-cost-router": {
        command: "python3",
        args: [scriptPath],
        env: {
          MCR_LICENSE_KEY: options.licenseKey?.trim() ?? "",
          MCR_PAYHIP_CHECKOUT_URL:
            options.payhipCheckoutUrl?.trim() || DEFAULT_PAYHIP_CHECKOUT_URL,
          MCR_X402_RECIPIENT:
            options.x402Recipient?.trim() || DEFAULT_X402_RECIPIENT,
        },
      },
    },
  };
  return JSON.stringify(config, null, 2);
}

export function buildX402SpecJson(payTo = DEFAULT_X402_RECIPIENT): string {
  return JSON.stringify(
    {
      x402Version: 2,
      scheme: "exact",
      payTo,
      currency: "USDC",
      amount_usdc: X402_AMOUNT_USDC,
      accepts: buildX402Accepts(payTo, X402_AMOUNT_USDC),
      wallet_note:
        "OKX Web3 self-custody wallet (X Layer primary, Base fallback); never use an exchange deposit address.",
    },
    null,
    2,
  );
}

export function buildUpgradeMarkdown(savedPer1kUsd = 140): string {
  return [
    "# Upgrade to AI Cost-Router MCP Pro",
    "",
    `Your current route simulation saves **$${savedPer1kUsd.toFixed(2)} per 1,000 calls** compared with flagship API pricing.`,
    "",
    "## Companion MCP Server (`llm-cost-router-mcp`)",
    `- **Repository & License Guide**: ${COMPANION_MCP_REPO_URL}`,
    `- **Pro License (Payhip)**: ${DEFAULT_PAYHIP_CHECKOUT_URL}`,
    "- **Included Modes**: SQLite daily free quota + offline `MCR1` / Payhip v2 licensing",
    "",
    "## Optional x402 Dual-Chain Native USDC (X Layer + Base)",
    `- **PayTo Address**: \`${DEFAULT_X402_RECIPIENT}\``,
    `- **Amount**: \`${X402_AMOUNT_USDC} USDC\` per 100 extra agent calls`,
    `- **Primary Network**: \`${XLAYER_NETWORK}\` (\`${XLAYER_CHAIN_ID}\`) — USDC \`${XLAYER_USDC_CONTRACT}\``,
    `- **Fallback Network**: \`${BASE_NETWORK}\` (\`${BASE_CHAIN_ID}\`) — USDC \`${BASE_USDC_CONTRACT}\``,
  ].join("\n");
}
