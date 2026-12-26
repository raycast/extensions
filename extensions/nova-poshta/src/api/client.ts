import { getPreferenceValues } from "@raycast/api";
import { setTimeout as sleep } from "node:timers/promises";

const ENDPOINT = "https://api.novaposhta.ua/v2.0/json/";
const DEFAULT_LIMITS = { retryDelays: [2_000, 5_000, 10_000], timeout: 20_000 };
// The API spells it "To many requests"
const RATE_LIMIT = /too? many requests/i;

export type Row = Record<string, unknown>;

interface ApiResponse {
  success: boolean;
  data: Row[];
  errors: string[];
}

export async function callApi(
  modelName: string,
  calledMethod: string,
  methodProperties: Row,
  { retryDelays, timeout } = DEFAULT_LIMITS,
): Promise<Row[]> {
  const { apiKey } = getPreferenceValues<Preferences>();

  for (let attempt = 0; ; attempt++) {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: apiKey.trim(), modelName, calledMethod, methodProperties }),
      signal: AbortSignal.timeout(timeout),
    });

    const canRetry = attempt < retryDelays.length;
    if (response.status === 429 && canRetry) {
      await sleep(retryDelays[attempt]);
      continue;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const body = (await response.json()) as ApiResponse;
    if (body.success) return body.data;

    const message = body.errors.join("; ") || "Unknown API error";
    if (!RATE_LIMIT.test(message) || !canRetry) throw new Error(message);
    await sleep(retryDelays[attempt]);
  }
}

export function formatDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}.${month}.${date.getFullYear()}`;
}
