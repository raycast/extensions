import type { VolumeCharge, VolumeRefund } from "@src/lib/widgets/volume";
import type { PayoutSource as BalancePayout } from "@src/lib/widgets/balance";
import type { DisputeSource, PayoutSource, SubscriptionSource } from "@src/lib/widgets/needs-attention";
import type { ListPage } from "@src/lib/widgets/list";

/**
 * Typed builders for widget tests: the subset of each Stripe object the widgets read (a `Pick` of the SDK type).
 * Test-only; not imported by the extension.
 */

/** 10 Dec 2026, 09:30 UTC (10:30 in Zurich). */
export const NOW = new Date(Date.UTC(2026, 11, 10, 9, 30));
export const NOW_S = Math.floor(NOW.getTime() / 1000);
export const HOUR = 3600;

let seq = 0;
const id = (prefix: string) => `${prefix}_${++seq}`;

/** A charge; by default captured in full when it succeeded, like a card payment without manual capture. */
export const charge = (overrides: Partial<VolumeCharge> = {}): VolumeCharge => {
  const amount = overrides.amount ?? 1000;
  const succeeded = (overrides.status ?? "succeeded") === "succeeded";
  return {
    id: id("ch"),
    amount,
    amount_captured: succeeded ? amount : 0,
    captured: succeeded,
    currency: "usd",
    status: "succeeded",
    created: NOW_S - HOUR,
    ...overrides,
  };
};

export const refund = (overrides: Partial<VolumeRefund> = {}): VolumeRefund => ({
  id: id("re"),
  amount: 500,
  currency: "usd",
  status: "succeeded",
  created: NOW_S - HOUR,
  ...overrides,
});

export const payout = (overrides: Partial<PayoutSource & BalancePayout> = {}): PayoutSource & BalancePayout => ({
  id: id("po"),
  amount: 10000,
  currency: "usd",
  status: "pending",
  created: NOW_S - 2 * HOUR,
  arrival_date: NOW_S + 24 * HOUR,
  failure_code: null,
  ...overrides,
});

export const dispute = (
  overrides: Partial<Omit<DisputeSource, "evidence_details">> & { dueBy?: number | null } = {},
): DisputeSource => {
  const { dueBy = NOW_S + 3 * 24 * HOUR, ...rest } = overrides;
  return {
    id: id("dp"),
    amount: 5000,
    currency: "usd",
    status: "needs_response",
    reason: "fraudulent",
    created: NOW_S - 24 * HOUR,
    evidence_details: { due_by: dueBy },
    ...rest,
  };
};

export const subscription = (overrides: Partial<SubscriptionSource> = {}): SubscriptionSource => ({
  id: id("sub"),
  status: "past_due",
  created: NOW_S - 40 * 24 * HOUR,
  currency: "usd",
  customer: { id: "cus_1", name: "Marco Rossi", email: "marco@example.com" },
  ...overrides,
});

/** A fake list endpoint over `items` that honours `limit`, `starting_after` and `created[gte]`, and records params. */
export const listEndpoint = <T extends { id: string; created?: number }>(items: T[]) => {
  const calls: Record<string, unknown>[] = [];
  const list = async (params: object): Promise<ListPage<T>> => {
    const p = params as { limit?: number; starting_after?: string; created?: { gte?: number }; status?: string };
    calls.push({ ...p });
    const filtered = items.filter(
      (i) =>
        (p.created?.gte === undefined || (i.created ?? 0) >= p.created.gte) &&
        (p.status === undefined || (i as { status?: string }).status === p.status),
    );
    const start = p.starting_after ? filtered.findIndex((i) => i.id === p.starting_after) + 1 : 0;
    const limit = p.limit ?? 10;
    return { data: filtered.slice(start, start + limit), has_more: start + limit < filtered.length };
  };
  return { list, calls };
};
