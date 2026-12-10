import { describe, expect, it } from "vitest";
import { formatAmount } from "@src/lib/money";
import { balanceTransactionFixture } from "@src/lib/fixtures/stripe";
import { formatAvailableOn, toBalanceTransactionViewModel } from "@src/lib/mappers/balance-transactions";

const signed = (amount: number, currency = "usd") => formatAmount(amount, currency, { signDisplay: true });

describe("toBalanceTransactionViewModel", () => {
  it("shows the gross amount with a plus sign, the fee as a deduction and the net", () => {
    const vm = toBalanceTransactionViewModel(balanceTransactionFixture());
    expect(vm).toMatchObject({
      id: "txn_123",
      title: signed(2000),
      typeLabel: "Charge",
      statusLabel: "Available",
      subtitle: "Charge",
      amount: signed(2000),
      fee: signed(-88),
      net: signed(1912),
      sourceId: "ch_123",
    });
    expect(vm.amount.startsWith("+")).toBe(true);
    expect(vm.fee.startsWith("-")).toBe(true);
  });

  it("keeps refunds negative", () => {
    const vm = toBalanceTransactionViewModel(
      balanceTransactionFixture({
        type: "refund",
        amount: -2000,
        fee: 0,
        net: -2000,
        description: "REFUND FOR CHARGE",
      }),
    );
    // Stripe's all-caps description stays in the detail; the row shows the type.
    expect(vm.title).toBe(signed(-2000));
    expect(vm.subtitle).toBe("Refund");
    expect(vm.description).toBe("REFUND FOR CHARGE");
    expect(vm.amount).toBe(signed(-2000));
    expect(vm.fee).toBe(signed(0));
    expect(vm.fee.startsWith("-")).toBe(false);
    expect(vm.net).toBe(signed(-2000));
  });

  it("shows fee refunds (negative fees) as a credit", () => {
    const vm = toBalanceTransactionViewModel(balanceTransactionFixture({ fee: -30 }));
    expect(vm.fee).toBe(signed(30));
  });

  it("omits the subtitle for zero-amount transactions and handles a missing source", () => {
    const vm = toBalanceTransactionViewModel(
      balanceTransactionFixture({ type: "stripe_fee", amount: 0, fee: 0, net: 0, source: null }),
    );
    expect(vm.subtitle).toBeUndefined();
    expect(vm.title).toBe("Stripe Fee");
    expect(vm.sourceId).toBeUndefined();
  });

  it("leads with the amount and keeps readable descriptions", () => {
    const vm = toBalanceTransactionViewModel(balanceTransactionFixture({ description: "Pro Plan · Nov 2026" }));
    expect(vm.title).toBe(signed(2000));
    expect(vm.subtitle).toBe("Pro Plan · Nov 2026");
  });

  it("formats zero-decimal currencies", () => {
    const vm = toBalanceTransactionViewModel(
      balanceTransactionFixture({ amount: 1000, fee: 40, net: 960, currency: "jpy" }),
    );
    expect(vm.amount).toBe(signed(1000, "jpy"));
    expect(vm.net).toBe(signed(960, "jpy"));
  });
});

describe("formatAvailableOn", () => {
  it("shows Stripe's 00:00 UTC date as that date, also west of UTC", () => {
    const tz = process.env.TZ;
    process.env.TZ = "America/Los_Angeles";
    try {
      const availableOn = Date.UTC(2026, 11, 11) / 1000;
      expect(formatAvailableOn(availableOn)).toBe("11/12/2026");
      expect(
        toBalanceTransactionViewModel(balanceTransactionFixture({ available_on: availableOn })).availableOnLabel,
      ).toBe("11/12/2026");
      expect(formatAvailableOn(0)).toBe("");
    } finally {
      if (tz === undefined) delete process.env.TZ;
      else process.env.TZ = tz;
    }
  });
});
