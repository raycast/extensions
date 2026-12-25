import * as cheerio from "cheerio";
import { currencyName, normalizeCode } from "../currency";
import { isPositive, nepalDate, request, SourceError, toNumber } from "../http";
import { Rate, RateSheet } from "../types";

/**
 * Laxmi Sunrise Bank renders a plain HTML table: Currency | Unit | Buying (<50) | Buying (≥50) | Selling.
 * The page always shows the latest published sheet (Friday's on a Saturday) with its own "As of" date.
 */
export async function fetchLaxmi(): Promise<RateSheet> {
  const response = await request("https://www.laxmisunrise.com/rates/forex/");
  const $ = cheerio.load(await response.text());

  const rates: Rate[] = [];
  $("#lb-forex-view table tbody tr, table tbody tr").each((_, row) => {
    const cells = $(row)
      .find("td")
      .map((__, td) => $(td).text().trim())
      .get();
    if (cells.length < 5) return;

    const code = normalizeCode(cells[0]);
    const unit = toNumber(cells[1]);
    const buySmall = toNumber(cells[2]);
    const buy = toNumber(cells[3]);
    const sell = toNumber(cells[4]);
    if (!code || !isPositive(buy) || !isPositive(sell) || rates.some((r) => r.code === code)) return;

    rates.push({
      code,
      name: currencyName(code),
      unit: isPositive(unit) ? unit : 1,
      buy,
      buySmallNotes: isPositive(buySmall) && buySmall !== buy ? buySmall : undefined,
      sell,
    });
  });

  if (rates.length === 0) throw new SourceError("Laxmi Sunrise Bank page had no exchange rate table.");

  // e.g. <h5>As of 2026-12-11 09:23 AM</h5>, or the date picker's value.
  const asOf = $("#lb-forex-view h5")
    .first()
    .text()
    .replace(/^\s*As of\s*/i, "")
    .trim();
  const pickerDate = $("#forex-date").attr("value")?.trim();

  return { bank: "LAXMI", publishedAt: asOf || pickerDate || nepalDate(), rates };
}
