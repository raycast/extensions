import { currencyName, normalizeCode } from "../currency";
import { isPositive, LOOKBACK_DAYS, recentNepalDates, request, SourceError, toNumber } from "../http";
import { Rate, RateSheet } from "../types";

interface NmbBlock {
  effective_at?: string;
  rates?: Array<{
    code?: string;
    currency_name?: string;
    unit?: number | string;
    buying_below_50?: string | number;
    buying_above_50?: string | number;
    selling_rate?: string | number;
  }>;
}

/** Days fetched concurrently per round; most lookups finish in the first round. */
const BATCH_SIZE = 4;

/**
 * Extracts the JSON array that follows `"groupBlocks":` in NMB's React Server Components payload,
 * using bracket matching so nested arrays and strings with brackets don't cut it short.
 */
function extractGroupBlocks(payload: string): NmbBlock[] {
  const key = '"groupBlocks":';
  const start = payload.indexOf(key);
  if (start === -1) return [];
  const i = start + key.length;
  if (payload[i] !== "[") return [];

  let depth = 0;
  let inString = false;
  for (let j = i; j < payload.length; j++) {
    const ch = payload[j];
    if (inString) {
      if (ch === "\\") j++;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "[" || ch === "{") depth++;
    else if (ch === "]" || ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          const parsed = JSON.parse(payload.slice(i, j + 1));
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      }
    }
  }
  return [];
}

function toRates(block: NmbBlock): Rate[] {
  const rates: Rate[] = [];
  for (const r of block.rates ?? []) {
    const code = normalizeCode(String(r.code ?? ""));
    const buy = toNumber(r.buying_above_50 ?? r.buying_below_50);
    const buySmall = toNumber(r.buying_below_50);
    const sell = toNumber(r.selling_rate);
    if (!code || !isPositive(buy) || !isPositive(sell)) continue;
    rates.push({
      code,
      name: currencyName(code, r.currency_name),
      unit: Number(r.unit) || 1,
      buy,
      buySmallNotes: isPositive(buySmall) && buySmall !== buy ? buySmall : undefined,
      sell,
    });
  }
  return rates;
}

async function fetchDay(date: string): Promise<NmbBlock | undefined> {
  const response = await request(`https://www.nmb.com.np/en/forex?date=${date}`, { headers: { RSC: "1" } });
  const blocks = extractGroupBlocks(await response.text()).filter((b) => b.rates && b.rates.length > 0);
  // Several blocks are published when rates change during the day; use the one with the latest timestamp.
  const time = (b: NmbBlock) => Date.parse(b.effective_at ?? "") || 0;
  return blocks.reduce<NmbBlock | undefined>(
    (latest, b) => (!latest || time(b) > time(latest) ? b : latest),
    undefined,
  );
}

/**
 * NMB Bank embeds rates in its Next.js page payload, one page per date, and returns nothing for Saturdays, holidays
 * or before the morning update. Walk back from today (Nepal time) in small concurrent batches and use the newest
 * day that has rates, e.g. Friday's on a Saturday.
 */
export async function fetchNmb(): Promise<RateSheet> {
  const dates = recentNepalDates(LOOKBACK_DAYS);
  let failures = 0;
  let lastError: unknown;

  for (let offset = 0; offset < dates.length; offset += BATCH_SIZE) {
    const batch = dates.slice(offset, offset + BATCH_SIZE);
    const results = await Promise.allSettled(batch.map(fetchDay));

    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      if (result.status === "rejected") {
        failures++;
        lastError = result.reason;
        continue;
      }
      const rates = result.value ? toRates(result.value) : [];
      if (rates.length > 0) {
        return { bank: "NMB", publishedAt: result.value?.effective_at || batch[i], rates };
      }
    }

    // Every request in the first round failed: the site is down or unreachable, so stop instead of retrying.
    if (offset === 0 && failures === batch.length) throw lastError;
  }

  throw new SourceError(`No rates published in the last ${LOOKBACK_DAYS} days.`);
}
