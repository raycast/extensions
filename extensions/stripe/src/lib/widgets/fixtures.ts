import type { VolumeCharge, VolumeRefund } from "@src/lib/widgets/volume";
import type { PayoutSource } from "@src/lib/widgets/balance";
import type { ListPage } from "@src/lib/widgets/list";
import type { PendingTransactionSource } from "@src/lib/widgets/payout-estimate";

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

export const payout = (
  overrides: Partial<PayoutSource & { created: number }> = {},
): PayoutSource & { created: number } => ({
  id: id("po"),
  amount: 10000,
  currency: "usd",
  status: "pending",
  created: NOW_S - 2 * HOUR,
  arrival_date: NOW_S + 24 * HOUR,
  ...overrides,
});

/** A pending balance transaction (a charge's net) that becomes available in two days. */
export const balanceTransaction = (overrides: Partial<PendingTransactionSource> = {}): PendingTransactionSource => ({
  id: id("txn"),
  net: 1000,
  currency: "usd",
  status: "pending",
  created: NOW_S - HOUR,
  available_on: NOW_S + 48 * HOUR,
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
