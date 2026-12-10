import { describe, expect, it } from "vitest";
import { formatAmount } from "@src/lib/money";
import { balanceFixture } from "@src/lib/fixtures/stripe";
import { toBalanceSections } from "@src/lib/mappers/balance";

describe("toBalanceSections", () => {
  it("maps each currency with its source types and drops empty sections", () => {
    const sections = toBalanceSections(balanceFixture());
    expect(sections.map((s) => s.title)).toEqual(["Available", "Incoming"]);
    expect(sections[0].funds[0]).toEqual({
      key: "available-usd",
      currency: "usd",
      currencyLabel: "USD",
      kindLabel: "Available",
      amount: formatAmount(123456, "usd"),
      sourceTypes: [
        { label: "Card", amount: formatAmount(100000, "usd") },
        { label: "Bank Account", amount: formatAmount(23456, "usd") },
      ],
    });
  });

  it("formats zero-decimal balances in whole units", () => {
    const [, incoming] = toBalanceSections(balanceFixture());
    expect(incoming.kind).toBe("pending");
    expect(incoming.funds[0].kindLabel).toBe("Incoming");
    expect(incoming.funds[0].amount).toBe(formatAmount(5000, "jpy"));
    expect(incoming.funds[0].amount).toContain("5,000");
  });

  it("handles a balance without connect_reserved or source types", () => {
    const sections = toBalanceSections({ available: [{ amount: -300, currency: "EUR" }], pending: [] });
    expect(sections).toHaveLength(1);
    expect(sections[0].funds[0]).toMatchObject({ currency: "eur", sourceTypes: [], amount: formatAmount(-300, "eur") });
  });

  it("returns no sections for an empty balance", () =>
    expect(toBalanceSections({ available: [], pending: [] })).toEqual([]));
});
