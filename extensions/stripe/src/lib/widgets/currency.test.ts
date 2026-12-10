import { describe, expect, it } from "vitest";
import {
  describeCurrencyOrder,
  formatMoreCurrencies,
  orderCurrencies,
  sumByCurrency,
  summarizeCurrencies,
} from "@src/lib/widgets/currency";

describe("sumByCurrency", () => {
  it("never adds different currencies, counts items and orders by currency code", () => {
    const totals = sumByCurrency([
      { currency: "usd", amount: 1000 },
      { currency: "chf", amount: 4900 },
      { currency: "USD", amount: 500 },
      { currency: "jpy", amount: 30 },
    ]);
    expect(totals).toEqual([
      { currency: "chf", amount: 4900, count: 1 },
      { currency: "jpy", amount: 30, count: 1 },
      { currency: "usd", amount: 1500, count: 2 },
    ]);
  });

  it("drops zero totals unless asked to keep them", () => {
    const items = [
      { currency: "eur", amount: 100 },
      { currency: "eur", amount: -100 },
      { currency: "usd", amount: 1 },
    ];
    expect(sumByCurrency(items)).toEqual([{ currency: "usd", amount: 1, count: 1 }]);
    expect(sumByCurrency(items, { keepZero: true })).toHaveLength(2);
  });
});

describe("orderCurrencies", () => {
  const totals = [
    { currency: "chf", amount: 4900, count: 1 },
    { currency: "eur", amount: 3000, count: 5 },
    { currency: "usd", amount: 150000, count: 2 },
  ];
  it("puts the default currency first, then most items first", () => {
    expect(orderCurrencies(totals, "CHF", "count").map((t) => t.currency)).toEqual(["chf", "eur", "usd"]);
    expect(orderCurrencies(totals, undefined, "count").map((t) => t.currency)).toEqual(["eur", "usd", "chf"]);
  });
  it("orders by code without counts, never by amount", () => {
    expect(orderCurrencies(totals, "usd", "code").map((t) => t.currency)).toEqual(["usd", "chf", "eur"]);
    expect(orderCurrencies(totals, "gbp", "code").map((t) => t.currency)).toEqual(["chf", "eur", "usd"]);
  });
});

describe("describeCurrencyOrder", () => {
  it("says how currencies are ordered, and nothing for one currency", () => {
    expect(describeCurrencyOrder(["usd"], "usd", "count")).toBe("");
    expect(describeCurrencyOrder(["chf", "usd"], "chf", "count")).toBe(
      "Default currency (CHF) first, then by most payments; currencies are not converted",
    );
    expect(describeCurrencyOrder(["eur", "usd"], undefined, "count")).toBe(
      "Currencies by most payments, not converted",
    );
    expect(describeCurrencyOrder(["eur", "usd"], "gbp", "code")).toBe("Currencies by currency code, not converted");
  });
});

describe("summarizeCurrencies", () => {
  it("shows the first total and notes the other currencies", () => {
    const summary = summarizeCurrencies(
      [
        { currency: "usd", amount: 150000 },
        { currency: "chf", amount: 4900 },
        { currency: "jpy", amount: 980 },
      ],
      "0",
      { locale: "en-US" },
    );
    expect(summary.value).toBe("$1,500.00");
    expect(summary.more).toBe("+2 currencies");
    expect(summary.all.replace(/\s/g, " ")).toBe("$1,500.00 · CHF 49.00 · ¥980");
  });

  it("uses the empty text without totals", () => {
    expect(summarizeCurrencies([], "0")).toEqual({ value: "0", more: "", all: "" });
  });

  it("pluralises the note", () => {
    expect(formatMoreCurrencies(0)).toBe("");
    expect(formatMoreCurrencies(1)).toBe("+1 currency");
    expect(formatMoreCurrencies(4)).toBe("+4 currencies");
  });
});
