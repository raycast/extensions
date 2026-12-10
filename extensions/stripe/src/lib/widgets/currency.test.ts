import { describe, expect, it } from "vitest";
import { formatMoreCurrencies, preferCurrency, sumByCurrency, summarizeCurrencies } from "@src/lib/widgets/currency";

describe("sumByCurrency", () => {
  it("never adds different currencies and orders largest first (major units)", () => {
    const totals = sumByCurrency([
      { currency: "usd", amount: 1000 },
      { currency: "chf", amount: 4900 },
      { currency: "USD", amount: 500 },
      { currency: "jpy", amount: 30 },
    ]);
    expect(totals).toEqual([
      { currency: "chf", amount: 4900 },
      { currency: "jpy", amount: 30 },
      { currency: "usd", amount: 1500 },
    ]);
  });

  it("compares in major units, so zero- and three-decimal currencies are not off by 100x", () => {
    // 5 KWD (5000 minor) > 40 JPY > 0.50 USD.
    expect(
      sumByCurrency([
        { currency: "usd", amount: 50 },
        { currency: "jpy", amount: 40 },
        { currency: "kwd", amount: 5000 },
      ]).map((t) => t.currency),
    ).toEqual(["jpy", "kwd", "usd"]);
  });

  it("drops zero totals unless asked to keep them", () => {
    const items = [
      { currency: "eur", amount: 100 },
      { currency: "eur", amount: -100 },
      { currency: "usd", amount: 1 },
    ];
    expect(sumByCurrency(items)).toEqual([{ currency: "usd", amount: 1 }]);
    expect(sumByCurrency(items, { keepZero: true })).toHaveLength(2);
  });
});

describe("preferCurrency", () => {
  const totals = [
    { currency: "usd", amount: 150000 },
    { currency: "eur", amount: 3000 },
    { currency: "chf", amount: 4900 },
  ];
  it("moves the default currency first and keeps the rest in order", () => {
    expect(preferCurrency(totals, "CHF").map((t) => t.currency)).toEqual(["chf", "usd", "eur"]);
  });
  it("keeps the order without a default or when it has no total", () => {
    expect(preferCurrency(totals, undefined)).toEqual(totals);
    expect(preferCurrency(totals, "gbp")).toEqual(totals);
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
