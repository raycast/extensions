import { useFetch } from "@raycast/utils";

export const PRICES_URL = "https://raw.githubusercontent.com/Mattbusel/llm-prices/main/prices.json";
export const PRO_URL = "https://prices.tensorust.com/";
const FIRST_PARTY = ["anthropic", "openai", "google", "deepseek", "mistral", "xai", "cohere", "perplexity"];

export interface Model {
  provider: string;
  model: string;
  name: string;
  aliases: string[];
  status: string;
  input: number | null;
  output: number | null;
  cache_read: number | null;
  cache_write: number | null;
  batch_input: number | null;
  batch_output: number | null;
  source_url: string | null;
  checked: string | null;
}

interface RawModel {
  provider: string;
  model: string;
  name?: string;
  aliases?: string[];
  status?: string;
  input?: number;
  output?: number;
  cache_read?: number;
  cache_write?: number | Record<string, number>;
  batch_input?: number;
  batch_output?: number;
  source_url?: string;
  checked?: string;
}

interface RawTable {
  generated?: string;
  models?: RawModel[];
}

export interface Table {
  generated: string | null;
  models: Model[];
}

const num = (v: unknown): number | null => (typeof v === "number" && isFinite(v) ? v : null);

export function slim(doc: RawTable): Table {
  return {
    generated: doc.generated ?? null,
    models: (doc.models ?? []).map((m) => {
      const cw = m.cache_write;
      const cacheWrite = cw && typeof cw === "object" ? num(cw["5m"] ?? Object.values(cw)[0]) : num(cw);
      return {
        provider: m.provider,
        model: m.model,
        name: m.name || m.model,
        aliases: Array.isArray(m.aliases) ? m.aliases : [],
        status: m.status || "listed",
        input: num(m.input),
        output: num(m.output),
        cache_read: num(m.cache_read),
        cache_write: cacheWrite,
        batch_input: num(m.batch_input),
        batch_output: num(m.batch_output),
        source_url: m.source_url ?? null,
        checked: m.checked ?? doc.generated ?? null,
      };
    }),
  };
}

export function usePrices() {
  return useFetch<Table>(PRICES_URL, {
    parseResponse: async (r) => slim((await r.json()) as RawTable),
    keepPreviousData: true,
  });
}

export function blended(m: Model): number {
  return m.input == null || m.output == null ? Infinity : (3 * m.input + m.output) / 4;
}

export function isFirstParty(m: Model): boolean {
  return FIRST_PARTY.includes(m.provider);
}

export function cost(m: Model, inputTokens: number, outputTokens: number): number | null {
  if (m.input == null || m.output == null) return null;
  return (inputTokens * m.input + outputTokens * m.output) / 1e6;
}

export function fmtUsd(v: number | null): string {
  if (v == null) return "n/a";
  if (v === 0) return "$0";
  if (v < 0.01) return "$" + v.toPrecision(2);
  if (v < 100)
    return (
      "$" +
      v
        .toFixed(v < 1 ? 3 : 2)
        .replace(/0+$/, "")
        .replace(/\.$/, "")
    );
  return "$" + Math.round(v).toLocaleString("en-US");
}

export function baseId(m: Model): string {
  return m.model.slice(m.model.lastIndexOf("/") + 1).toLowerCase();
}

export function cheaperElsewhere(all: Model[], m: Model): Model[] {
  const id = baseId(m);
  return all
    .filter((x) => x !== m && x.status !== "retired" && baseId(x) === id && blended(x) < blended(m))
    .sort((a, b) => blended(a) - blended(b))
    .slice(0, 3);
}

export function proUrl(m?: Model): string {
  const base = m
    ? `${PRO_URL}models/${encodeURIComponent(m.provider)}/${m.model.split("/").map(encodeURIComponent).join("/")}`
    : PRO_URL;
  return `${base}?channel=raycast`;
}
