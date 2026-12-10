import { describe, expect, it } from "vitest";
import {
  buildAttentionRows,
  countAttentionItems,
  disputeRows,
  formatAttentionCount,
  isAttentionRows,
  failedPayoutRows,
  loadNeedsAttention,
  pastDueRows,
  type NeedsAttentionInput,
} from "@src/lib/widgets/needs-attention";
import { HOUR, NOW, NOW_S, charge, dispute, listEndpoint, payout, subscription } from "@src/lib/widgets/fixtures";

const DAY = 24 * HOUR;
const empty: NeedsAttentionInput = {
  disputes: [],
  failedPayouts: [],
  pastDueSubscriptions: [],
  failedCharges: { count: 0, truncated: false },
};

describe("disputeRows", () => {
  it("keeps open disputes, soonest deadline first, with how long is left", () => {
    const rows = disputeRows(
      [
        dispute({ id: "dp_later", dueBy: NOW_S + 4 * DAY, currency: "usd", amount: 89900 }),
        dispute({ id: "dp_won", status: "won" }),
        dispute({ id: "dp_review", status: "under_review" }),
        dispute({
          id: "dp_soon",
          dueBy: NOW_S + 1.5 * DAY,
          status: "warning_needs_response",
          reason: "product_not_received",
          currency: "chf",
          amount: 125000,
        }),
        dispute({ id: "dp_nodue", dueBy: null }),
      ],
      NOW,
    );
    expect(rows.map((r) => r.id)).toEqual(["dp_soon", "dp_later", "dp_nodue"]);
    expect(rows[0]).toMatchObject({
      subtitle: "Product not received",
      accessory: "due in 1d",
      tone: "red",
      path: "disputes/dp_soon",
    });
    expect(rows[0].title.replace(/\s/g, " ")).toBe("CHF 1,250.00");
    expect(rows[1]).toMatchObject({ title: "$899.00", accessory: "due in 4d", tone: "orange" });
    expect(rows[2].accessory).toBe("respond");
  });

  it("says overdue once the deadline passed", () => {
    expect(disputeRows([dispute({ dueBy: NOW_S - HOUR })], NOW)[0]).toMatchObject({
      accessory: "overdue",
      tone: "red",
    });
  });
});

describe("failedPayoutRows", () => {
  it("keeps failed payouts from the last 30 days, newest first", () => {
    const rows = failedPayoutRows(
      [
        payout({ id: "po_old", status: "failed", created: NOW_S - 31 * DAY }),
        payout({ id: "po_a", status: "failed", created: NOW_S - 3 * DAY, failure_code: "account_closed" }),
        payout({ id: "po_b", status: "failed", created: NOW_S - DAY }),
        payout({ id: "po_paid", status: "paid" }),
      ],
      NOW,
    );
    expect(rows.map((r) => r.id)).toEqual(["po_b", "po_a"]);
    expect(rows[1]).toMatchObject({
      accessory: "3d ago",
      tooltip: "Payout failed · Account closed",
      path: "payouts/po_a",
    });
  });
});

describe("pastDueRows", () => {
  it("names the customer", () => {
    const rows = pastDueRows([
      subscription({ id: "sub_a" }),
      subscription({ id: "sub_b", customer: { id: "cus_2", name: null, email: "b@example.com" } }),
      subscription({ id: "sub_c", customer: "cus_3" }),
      subscription({ id: "sub_ok", status: "active" }),
    ]);
    expect(rows.map((r) => r.title)).toEqual(["Marco Rossi", "b@example.com", "cus_3"]);
    expect(rows[0].path).toBe("subscriptions/sub_a");
  });
});

describe("buildAttentionRows", () => {
  it("orders disputes, payouts, subscriptions, then the failed payments count", () => {
    const rows = buildAttentionRows(
      {
        disputes: [dispute({ id: "dp_1" })],
        failedPayouts: [payout({ id: "po_1", status: "failed" })],
        pastDueSubscriptions: [subscription({ id: "sub_1" })],
        failedCharges: { count: 3, truncated: false },
      },
      NOW,
      12,
    );
    expect(rows.map((r) => r.kind)).toEqual(["dispute", "payout", "subscription", "failed-charges"]);
    expect(rows[3]).toMatchObject({ title: "3 Failed Payments", path: "payments", query: { status: "failed" } });
    expect(countAttentionItems(rows)).toBe(4);
  });

  it("is empty when nothing needs attention", () => {
    expect(buildAttentionRows(empty, NOW, 12)).toEqual([]);
  });

  it("caps the rows, keeps the failed payments row and counts what it left out", () => {
    const disputes = Array.from({ length: 15 }, (_, i) => dispute({ id: `dp_${i}`, dueBy: NOW_S + (i + 1) * HOUR }));
    const rows = buildAttentionRows({ ...empty, disputes, failedCharges: { count: 300, truncated: true } }, NOW, 11);
    expect(rows).toHaveLength(11);
    expect(rows.slice(0, 9).map((r) => r.id)).toEqual(disputes.slice(0, 9).map((d) => d.id));
    expect(rows[9]).toMatchObject({ kind: "more", title: "6 More", hidden: 6 });
    expect(rows[10]).toMatchObject({ kind: "failed-charges", title: "300+ Failed Payments" });
    expect(countAttentionItems(rows)).toBe(16);
  });

  it("fits exactly without a more row", () => {
    const disputes = Array.from({ length: 4 }, () => dispute());
    expect(buildAttentionRows({ ...empty, disputes }, NOW, 4).map((r) => r.kind)).toEqual(Array(4).fill("dispute"));
  });
});

describe("lists that hit their page cap", () => {
  const none = { disputes: false, payouts: false, subscriptions: false };

  it("never looks all clear: an empty card gets a More in Dashboard row", () => {
    const rows = buildAttentionRows({ ...empty, truncated: { ...none, disputes: true } }, NOW, 11);
    expect(rows).toEqual([
      expect.objectContaining({ kind: "more", title: "More in Dashboard", path: "disputes", truncated: true }),
    ]);
    expect(formatAttentionCount(rows)).toBe("0+ to review");
  });

  it("ends the shown rows with a more row and counts N+", () => {
    const rows = buildAttentionRows(
      {
        ...empty,
        disputes: [dispute()],
        failedPayouts: [payout({ status: "failed" })],
        truncated: { ...none, payouts: true },
      },
      NOW,
      11,
    );
    expect(rows.map((r) => r.kind)).toEqual(["dispute", "payout", "more"]);
    expect(rows[2]).toMatchObject({ path: "payouts", query: { status: "failed" } });
    expect(formatAttentionCount(rows)).toBe("2+ to review");
  });

  it("says N+ More when rows were left out too", () => {
    const disputes = Array.from({ length: 12 }, () => dispute());
    const rows = buildAttentionRows({ ...empty, disputes, truncated: { ...none, disputes: true } }, NOW, 11);
    expect(rows).toHaveLength(11);
    expect(rows[10]).toMatchObject({ kind: "more", title: "2+ More", hidden: 2 });
    expect(formatAttentionCount(rows)).toBe("12+ to review");
  });

  it("keeps the failed payments row when charges hit the cap, even with none failed among those read", () => {
    const rows = buildAttentionRows({ ...empty, failedCharges: { count: 0, truncated: true } }, NOW, 11);
    expect(rows).toEqual([
      expect.objectContaining({ kind: "failed-charges", title: "Failed Payments", subtitle: "Check in Dashboard" }),
    ]);
    expect(formatAttentionCount(rows)).toBe("0+ to review");
  });

  it("reads disputes past the default cap, as Stripe can't filter them by status", async () => {
    const older = Array.from({ length: 450 }, () => dispute({ status: "won" }));
    const disputes = listEndpoint([...older, dispute({ id: "dp_open_old" })]);
    const empty = listEndpoint([]);
    const input = await loadNeedsAttention(
      { disputes, payouts: empty, subscriptions: empty, charges: listEndpoint([]) },
      NOW,
    );
    expect(disputes.calls).toHaveLength(5);
    expect(input.disputes.map((d) => d.id)).toContain("dp_open_old");
    expect(input.truncated).toEqual(none);
  });
});

describe("isAttentionRows", () => {
  it("accepts rows and rejects other widgets' data", () => {
    expect(isAttentionRows(buildAttentionRows({ ...empty, disputes: [dispute()] }, NOW, 11))).toBe(true);
    expect(isAttentionRows({ gross: [], succeeded: 0 })).toBe(false);
    expect(isAttentionRows([{ currency: "usd", amount: 1 }])).toBe(false);
  });
});

describe("loadNeedsAttention", () => {
  it("reads each list with filters and counts failed charges of the last 24 hours", async () => {
    const disputes = listEndpoint([dispute()]);
    const payouts = listEndpoint([payout({ status: "failed" }), payout({ status: "paid" })]);
    const subscriptions = listEndpoint([subscription()]);
    const charges = listEndpoint([
      charge({ status: "failed", created: NOW_S - 2 * HOUR }),
      charge({ status: "failed", created: NOW_S - 25 * HOUR }),
      charge({ status: "succeeded" }),
    ]);
    const input = await loadNeedsAttention({ disputes, payouts, subscriptions, charges }, NOW);
    expect(payouts.calls[0]).toMatchObject({ status: "failed", created: { gte: NOW_S - 30 * DAY } });
    expect(subscriptions.calls[0]).toMatchObject({ status: "past_due", expand: ["data.customer"] });
    expect(charges.calls[0]).toMatchObject({ created: { gte: NOW_S - 24 * HOUR } });
    expect(input.failedPayouts).toHaveLength(1);
    expect(input.failedCharges).toEqual({ count: 1, truncated: false });
  });
});
