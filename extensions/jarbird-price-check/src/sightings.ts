export const JARBIRD_BASE_URL = "https://jarbird.com/api/v1";
export const JARBIRD_SIGHTINGS_URL = `${JARBIRD_BASE_URL}/sightings`;
export const JARBIRD_PRICING_URL = "https://jarbird.com/pricing/";
export const JARBIRD_SAFETY_URL = "https://jarbird.com/safety/";

export interface RawPricing {
  prompt?: string | number | null;
  completion?: string | number | null;
  input_cache_read?: string | number | null;
  input_cache_write?: string | number | null;
}

export interface RawBirdOffer {
  name: string;
  status: string;
  pricing?: RawPricing | null;
}

export interface RawSightingsModel {
  id: string;
  name?: string;
  list_pricing?: RawPricing | null;
  birds?: RawBirdOffer[];
}

export interface RawSightingsResponse {
  data?: {
    prices_as_of?: string;
    markup_rate?: number | string;
    models?: RawSightingsModel[];
  };
  prices_as_of?: string;
  markup_rate?: number | string;
  models?: RawSightingsModel[];
}

export interface ModelSpreadRow {
  id: string;
  name: string;
  vendor: string;
  listIn: number;
  listOut: number;
  listCacheRead: number | null;
  listCacheWrite: number | null;
  batchIn: number | null;
  batchOut: number | null;
  spotIn: number;
  spotOut: number;
  spotCacheRead: number | null;
  spotCacheWrite: number | null;
  bestBird: string | null;
  hasDiscount: boolean;
  discountVsListPct: number;
  discountVsBatchPct: number | null;
}

export interface ParsedSightings {
  pricesAsOf: string;
  markupRate: number;
  rows: ModelSpreadRow[];
}

function toPerMillion(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed * 1e6 : null;
}

export function formatPerMillion(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }
  if (value === 0) {
    return "$0.00";
  }
  if (value < 1) {
    return `$${value.toFixed(3)}`;
  }
  return `$${value.toFixed(2)}`;
}

export function formatSpreadPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }
  if (Math.abs(value) < 0.05) {
    return "0.0%";
  }
  return value > 0 ? `-${value.toFixed(1)}%` : `+${Math.abs(value).toFixed(1)}%`;
}

export function parseSightingsPayload(payload: RawSightingsResponse): ParsedSightings {
  const data = payload.data ?? payload;
  const models = Array.isArray(data.models) ? data.models : [];

  const batchByBase = new Map<string, RawPricing>();
  for (const model of models) {
    if (typeof model.id === "string" && model.id.endsWith(":batch") && model.list_pricing) {
      batchByBase.set(model.id.slice(0, -6), model.list_pricing);
    }
  }

  const rows: ModelSpreadRow[] = [];
  for (const model of models) {
    if (typeof model.id !== "string" || model.id.endsWith(":batch")) {
      continue;
    }
    const listPricing = model.list_pricing ?? {};
    const listIn = toPerMillion(listPricing.prompt) ?? 0;
    const listOut = toPerMillion(listPricing.completion) ?? 0;
    const listCacheRead = toPerMillion(listPricing.input_cache_read);
    const listCacheWrite = toPerMillion(listPricing.input_cache_write);

    const batchPricing = batchByBase.get(model.id);
    const batchIn = batchPricing ? toPerMillion(batchPricing.prompt) : null;
    const batchOut = batchPricing ? toPerMillion(batchPricing.completion) : null;

    const admittedOffers = (model.birds ?? []).filter(
      (bird) => bird.status === "admitted" && bird.pricing && toPerMillion(bird.pricing.prompt) !== null,
    );

    let bestOffer: RawBirdOffer | null = null;
    let bestIn = Number.POSITIVE_INFINITY;
    for (const offer of admittedOffers) {
      const offerIn = toPerMillion(offer.pricing?.prompt);
      if (offerIn !== null && offerIn < bestIn) {
        bestIn = offerIn;
        bestOffer = offer;
      }
    }

    const rawSpotIn = bestOffer ? (toPerMillion(bestOffer.pricing?.prompt) ?? listIn) : listIn;
    const rawSpotOut = bestOffer ? (toPerMillion(bestOffer.pricing?.completion) ?? listOut) : listOut;
    const rawSpotCacheRead = bestOffer ? toPerMillion(bestOffer.pricing?.input_cache_read) : listCacheRead;
    const rawSpotCacheWrite = bestOffer ? toPerMillion(bestOffer.pricing?.input_cache_write) : listCacheWrite;

    // Jarbird caps billing at OpenRouter list prices (0% beta markup).
    const spotIn = listIn > 0 ? Math.min(rawSpotIn, listIn) : rawSpotIn;
    const spotOut = listOut > 0 ? Math.min(rawSpotOut, listOut) : rawSpotOut;
    const spotCacheRead =
      rawSpotCacheRead !== null && listCacheRead !== null
        ? Math.min(rawSpotCacheRead, listCacheRead)
        : (rawSpotCacheRead ?? listCacheRead);
    const spotCacheWrite =
      rawSpotCacheWrite !== null && listCacheWrite !== null
        ? Math.min(rawSpotCacheWrite, listCacheWrite)
        : (rawSpotCacheWrite ?? listCacheWrite);

    const hasDiscount = Boolean(bestOffer && listIn > 0 && spotIn < listIn - 1e-9);
    const discountVsListPct = listIn > 0 ? ((listIn - spotIn) / listIn) * 100 : 0;
    const discountVsBatchPct = batchIn !== null && batchIn > 0 ? ((batchIn - spotIn) / batchIn) * 100 : null;
    const vendor = model.id.includes("/") ? model.id.split("/")[0] : "other";

    rows.push({
      id: model.id,
      name: model.name || model.id,
      vendor,
      listIn,
      listOut,
      listCacheRead,
      listCacheWrite,
      batchIn,
      batchOut,
      spotIn,
      spotOut,
      spotCacheRead,
      spotCacheWrite,
      bestBird: hasDiscount && bestOffer ? bestOffer.name : null,
      hasDiscount,
      discountVsListPct,
      discountVsBatchPct,
    });
  }

  rows.sort((a, b) => b.discountVsListPct - a.discountVsListPct || a.id.localeCompare(b.id));

  return {
    pricesAsOf: String(data.prices_as_of ?? ""),
    markupRate: Number(data.markup_rate ?? 0),
    rows,
  };
}
