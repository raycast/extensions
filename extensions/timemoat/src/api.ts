export const MCP_ENDPOINT = "https://supplyradar.bearcatty.workers.dev/mcp";

interface McpRpcResponse<T> {
  jsonrpc: string;
  id: number;
  result?: {
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: T;
    isError?: boolean;
  };
  error?: {
    code: number;
    message: string;
  };
}

let rpcId = 1;

export async function callMcpTool<T>(
  name: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(MCP_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": "TimeMoat-Raycast/1.0",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: rpcId++,
      method: "tools/call",
      params: {
        name,
        arguments: args,
      },
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`TimeMoat MCP returned HTTP ${response.status}`);
  }

  const payload = (await response.json()) as McpRpcResponse<T>;
  if (payload.error) {
    throw new Error(payload.error.message || "TimeMoat MCP tool error");
  }
  if (!payload.result || payload.result.isError) {
    const errText = payload.result?.content?.[0]?.text;
    throw new Error(errText || "TimeMoat MCP returned an empty result");
  }
  if (payload.result.structuredContent !== undefined) {
    return payload.result.structuredContent;
  }
  const text = payload.result.content?.[0]?.text;
  if (!text) {
    throw new Error("TimeMoat MCP returned no parseable content");
  }
  return JSON.parse(text) as T;
}

export interface AnomalyItem {
  id: string;
  kind: "daily_diff" | "live_audit" | string;
  severity: "drop" | "risk" | "audit" | string;
  radar: string;
  radar_label: string;
  entity_id: string;
  title: string;
  summary: string;
  delta_badge: string;
  date: string;
  previous_date: string | null;
  sha256: string;
  source_url: string;
  markdown_proof?: string;
}

export interface AnomaliesResponse {
  generated_at_utc: string;
  latest_snapshot_utc: string;
  total_matched: number;
  returned: number;
  items: AnomalyItem[];
}

export interface CloudMarketDBFlagship {
  id: string;
  name: string;
  track: string;
  cadence: string;
  verified_utc_date: string;
  source_url: string;
  indexed_skus: number;
  detailed_tracked_skus: number;
  vendors_indexed: number;
  aws_public_usd_count: number;
  aws_free_trial_count: number;
  azure_macc_eligible_count: number;
  scope_note: string;
}

export interface TourPriceDBFlagship {
  id: string;
  name: string;
  track: string;
  cadence: string;
  verified_utc_date: string;
  source_url: string;
  operators: string[];
  total_tours: number;
  total_upcoming_departures: number;
  bookable_departures: number;
  median_usd_per_day: number;
  avg_discount_pct: number;
  t60_deals_count: number;
  destinations_count: number;
  scope_note: string;
}

export interface SLALedgerFlagship {
  id: string;
  name: string;
  track: string;
  cadence: string;
  verified_utc_date: string;
  source_url: string;
  providers_monitored: number;
  detection_types: string[];
  providers: string[];
  scope_note: string;
}

export interface MarketPriceRecord {
  vault: string;
  track: string;
  title: string;
  brand: string;
  price: number | null;
  currency: string;
  verified_utc_date: string;
  source_url: string;
  tax_basis?: string | null;
  year?: number | string | null;
  hours?: number | string | null;
}

export interface MarketPricesResponse {
  brand: string;
  generated_at_utc: string;
  latest_snapshot_utc: string;
  indexed_total: number;
  total_matched: number;
  returned: number;
  flagships: {
    cloudmarketdb?: CloudMarketDBFlagship;
    tourpricedb?: TourPriceDBFlagship;
    slaledger?: SLALedgerFlagship;
  };
  records: MarketPriceRecord[];
}

export interface WarrantyCliffRecord {
  vault: string;
  category: string;
  brand_or_entity: string;
  summary: string;
  key_traps_or_rates: string[];
  pdf_sha256: string;
  pdf_url: string;
  source_url: string;
  verified_utc_date: string;
}

export interface WarrantyCliffsResponse {
  brand: string;
  generated_at_utc: string;
  latest_snapshot_utc: string;
  vault_count: number;
  indexed_total: number;
  total_matched: number;
  returned: number;
  records: WarrantyCliffRecord[];
}

export const RADAR_LABELS: Record<string, string> = {
  "ai-model-rates": "AI Model Rates",
  "enterprise-ai-rates": "Enterprise AI Rates",
  "gpu-neocloud-index": "GPU NeoCloud Index",
  "hf-model-watch": "HuggingFace Models",
  "brew-cask-watch": "Homebrew Casks",
  "oss-license-radar": "OSS License Radar",
  "mcp-registry-watch": "MCP Registry",
  "ext-watch": "Firefox Extensions",
  "chrome-ext-watch": "Chrome Extensions",
  "open-vsx-watch": "Open VSX",
  "jetbrains-market-watch": "JetBrains Marketplace",
  "wp-plugin-watch": "WordPress Plugins",
  "grafana-plugin-watch": "Grafana Plugins",
  "atlassian-app-watch": "Atlassian Marketplace",
  "nuget-supply-watch": "NuGet Supply",
};

export const TRACK_LABELS: Record<string, string> = {
  "2_cloud_sla": "Cloud, SLA & Telco",
  "3_equipment_assets": "Machinery, Energy & Hardware",
  "4_travel_warranties": "Travel & Expeditions",
};

export const WARRANTY_CATEGORY_LABELS: Record<string, string> = {
  home_battery: "Home Batteries",
  solar_panel: "Solar Panels",
  minisplit_hvac: "Mini-Split HVAC",
  water_heater: "Water Heaters",
  med_marina: "Med Marina Tariffs",
  mountain_rail: "Swiss Mountain Rail",
  timber_stumpage: "US Timber Stumpage",
  boarding_school: "EU Boarding School Fees",
};

export function buildAnomalyMarkdownProof(item: AnomalyItem): string {
  if (item.markdown_proof) return item.markdown_proof;
  const windowStr = item.previous_date
    ? `${item.previous_date} -> ${item.date}`
    : item.date;
  return [
    `**${item.title}** (${item.radar_label})`,
    `- Signal: \`${item.delta_badge}\` (${item.kind} / ${item.severity})`,
    `- Summary: ${item.summary}`,
    `- UTC Window: \`${windowStr}\``,
    `- SHA-256: \`${item.sha256}\``,
    `- Source: ${item.source_url}`,
  ].join("\n");
}

export function formatPrice(
  price: number | null | undefined,
  currency: string,
): string {
  if (price === null || price === undefined || Number.isNaN(price)) {
    return "N/A";
  }
  const formatted = Number.isInteger(price)
    ? price.toLocaleString("en-US")
    : price.toLocaleString("en-US", {
        minimumFractionDigits: Math.abs(price) >= 1 ? 2 : 0,
        maximumFractionDigits: 6,
      });
  return `${formatted} ${currency}`.trim();
}

export async function fetchAnomalies(
  radar: string,
  signal?: AbortSignal,
): Promise<AnomaliesResponse> {
  const args: Record<string, unknown> = { limit: 50 };
  if (radar !== "all") {
    args.radar = radar;
  }
  return callMcpTool<AnomaliesResponse>(
    "list_verified_anomalies",
    args,
    signal,
  );
}

export async function fetchMarketPrices(
  track: string,
  query: string,
  signal?: AbortSignal,
): Promise<MarketPricesResponse> {
  const args: Record<string, unknown> = { limit: 40 };
  if (track !== "all") {
    args.track = track;
  }
  const trimmed = query.trim();
  if (trimmed) {
    args.query = trimmed;
  }
  return callMcpTool<MarketPricesResponse>("query_market_prices", args, signal);
}

export async function fetchWarrantyCliffs(
  category: string,
  query: string,
  signal?: AbortSignal,
): Promise<WarrantyCliffsResponse> {
  const args: Record<string, unknown> = { limit: 40 };
  if (category !== "all") {
    args.category = category;
  }
  const trimmed = query.trim();
  if (trimmed) {
    args.query = trimmed;
  }
  return callMcpTool<WarrantyCliffsResponse>(
    "query_warranty_cliffs",
    args,
    signal,
  );
}
