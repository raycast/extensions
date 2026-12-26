import {
  findItem,
  get24hPrices,
  getItems,
  getLatestPrices,
  getTaxExemptNames,
  highAlchProfit,
  itemPricesUrl,
  isTaxExempt,
  itemWikiUrl,
  marginAfterTax,
} from "../lib/prices";

type Input = {
  /** The item's name, as the player would write it, e.g. "Abyssal whip", "shark" or "Saradomin brew(4)". An item ID also works. */
  item: string;
};

export default async function tool(input: Input) {
  const [items, latest, day, exemptNames] = await Promise.all([
    getItems(),
    getLatestPrices(),
    get24hPrices(),
    getTaxExemptNames().catch(() => null),
  ]);
  const item = findItem(items, input.item);
  if (!item) {
    throw new Error(`No tradeable item matches "${input.item}". It may be untradeable, or the name may be misspelled.`);
  }

  const price = latest[item.id];
  const average = day[item.id];
  const buy = price?.high ?? null;
  const taxExempt = exemptNames ? isTaxExempt(item, exemptNames) : false;
  const sell = price?.low ?? null;

  return {
    name: item.name,
    id: item.id,
    examine: item.examine,
    members: item.members,
    prices: {
      unit: "gp",
      instantBuyPrice: buy,
      lastInstantBuy: isoTime(price?.highTime),
      instantSellPrice: sell,
      lastInstantSell: isoTime(price?.lowTime),
      margin: buy != null && sell != null ? buy - sell : null,
      marginAfterTax: marginAfterTax(price, taxExempt),
      exemptFromGrandExchangeTax: exemptNames
        ? taxExempt
        : "unknown (couldn't load the exempt list; margin assumes the tax)",
      averageBuyPriceLast24h: average?.avgHighPrice ?? null,
      averageSellPriceLast24h: average?.avgLowPrice ?? null,
      volumeTradedLast24h: average ? average.highPriceVolume + average.lowPriceVolume : null,
    },
    buyLimitPer4Hours: item.limit ?? null,
    highAlchValue: item.highalch ?? null,
    highAlchProfit: highAlchProfit(item, latest),
    links: { wiki: itemWikiUrl(item), prices: itemPricesUrl(item) },
  };
}

function isoTime(unixSeconds: number | null | undefined): string | null {
  return unixSeconds ? new Date(unixSeconds * 1000).toISOString() : null;
}
