// Thin client for the public WIMSTA Calculation API (https://wimsta.com/tools/#calculation-api).
// No key, open CORS; every result is a range across published formulas.

export const API_BASE = "https://wimsta.com/api/calc";

export type Params = Record<string, string | number | boolean>;

export interface FormulaValue {
  key: string;
  registry_id?: string | null;
  value?: number;
  tdee?: number;
  bmr?: number;
  year?: string;
  out_of_range?: boolean;
}

export interface CalcResult {
  unit: string;
  low?: number;
  high?: number;
  midpoint?: number;
  band?: string;
  category?: string;
  recommended_low?: number;
  recommended_high?: number;
  low_litres?: number;
  high_litres?: number;
  bmr?: { low: number; high: number };
  bmi_healthy_range_kg?: { low: number; high: number };
  bands?: { key: string; low: number; high: number; recommended: boolean }[];
  zones_hrmax?: { index: number; low: number; high: number }[];
  formulas?: FormulaValue[];
}

export interface CalcResponse {
  calculator: string;
  inputs: Params;
  result: CalcResult;
  page_url: string;
  formula_urls?: string[];
  disclaimer: string;
  attribution_notice: string;
}

export function buildUrl(calculator: string, params: Params): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) q.set(k, String(v));
  return `${API_BASE}/${calculator}?${q.toString()}`;
}

export async function calc(calculator: string, params: Params): Promise<CalcResponse> {
  const res = await fetch(buildUrl(calculator, params), {
    headers: { Accept: "application/json", "User-Agent": "wimsta-raycast" },
    signal: AbortSignal.timeout(15000),
  });
  // A non-JSON error page (e.g. a 502) falls back to the HTTP status message below;
  // a body that fails to read on a 2xx response (stall, timeout) is a real error.
  const body = (await res.json().catch((error: unknown) => {
    if (res.ok) throw error;
    return {};
  })) as CalcResponse & { error?: string };
  if (!res.ok || body.error) throw new Error(body.error ?? `HTTP ${res.status}`);
  if (!body.result) throw new Error("Unexpected response from the WIMSTA API");
  return body;
}
