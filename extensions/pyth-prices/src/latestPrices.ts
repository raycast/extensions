import type {
  Channel,
  LatestPriceRequest,
  PriceFeedProperty,
} from "@pythnetwork/pyth-lazer-sdk";
import { DEFAULT_PRICE_SERVICE_URL } from "@pythnetwork/pyth-lazer-sdk";
import { z } from "zod";
import { pythFetch } from "./pythFetch";

/** How a feed's prices arrive: a stream channel, or repeated requests for the latest price. */
export type Rate = Channel | "polled";

// Premium allows 60 requests a minute, shared by everything that uses the key.
export const POLL_MS = 3000;

export const priceProperties: PriceFeedProperty[] = [
  "price",
  "exponent",
  "feedUpdateTimestamp",
  "marketSession",
];

export const PricesSchema = z.object({
  priceFeeds: z.array(z.unknown()),
  timestampUs: z.string().regex(/^\d+$/).transform(Number).pipe(z.int()),
});
const IdsSchema = z.array(z.int()).default([]);
const ResponseSchema = z.object({
  ignoredInvalidFeedIds: z
    .object({
      notEntitled: IdsSchema,
      unknownIds: IdsSchema,
      unstable: IdsSchema,
      unsupportedChannels: IdsSchema,
    })
    .optional(),
  parsed: PricesSchema,
});

/** The latest prices of `ids` in one request, and the feeds among them that the key can't read. */
export async function latestPrices(ids: number[], signal: AbortSignal) {
  const response = await pythFetch(
    `${DEFAULT_PRICE_SERVICE_URL}/v1/latest_price`,
    ResponseSchema,
    AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    {
      channel: "fixed_rate@1000ms",
      formats: [],
      ignoreInvalidFeeds: true,
      parsed: true,
      priceFeedIds: ids,
      properties: priceProperties,
    } satisfies LatestPriceRequest,
  );
  return {
    denied: Object.values(response?.ignoredInvalidFeedIds ?? {}).flat(),
    prices: response?.parsed,
  };
}

/** Pyth sends a price as an integer and the power of ten that scales it. */
export function scalePrice(price: string | number, exponent: number) {
  return Number(`${price}e${exponent}`);
}
