import type { AuthFile, ConnectionId } from "../api";
import { loadQuota, percentLeft, supportsQuota, type QuotaResult } from "../quota";
import { displayWindowLabel, normalizeBucketLabel } from "../windowLabels";

const PERIODS = { "7d": 7 * 24 * 3_600_000, "5h": 5 * 3_600_000 };
export type WidgetQuotaWindow = keyof typeof PERIODS;

export async function loadAccountQuota(
  connection: ConnectionId,
  account: AuthFile,
  force = false,
): Promise<QuotaResult | null> {
  return supportsQuota(account) ? loadQuota(connection, account, force) : null;
}

/** Count each reporting account once, preferring its general quota for the selected period. */
export function summarizeProviderQuota(
  quotas: (QuotaResult | null)[],
  windowType: WidgetQuotaWindow,
  now = Date.now(),
) {
  const windows = quotas.map((result) => {
    const matches = (result?.quota?.windows ?? []).flatMap((window) => {
      // A cached reading belongs to the old window after its scheduled reset passes.
      if (result?.error && window.resetsAt !== null && window.resetsAt <= now) return [];
      const label = displayWindowLabel(window.label);
      const bucket = normalizeBucketLabel(window.label.split(" / ").at(-1) ?? window.label);
      if (window.periodMs !== PERIODS[windowType] && bucket !== windowType && !bucket.startsWith(`${windowType} `))
        return [];
      const left = percentLeft(window);
      return left !== null && Number.isFinite(left) ? [{ label, left, resetsAt: window.resetsAt }] : [];
    });
    const general = matches.filter((window) => window.label === windowType);
    return general.length ? general : matches;
  });
  const remaining = windows.map((account) =>
    account.length ? Math.min(...account.map((window) => window.left)) : null,
  );
  const known = remaining.filter((left): left is number => left !== null);
  const futureResets = windows.flatMap((account) =>
    account.flatMap(({ resetsAt }) =>
      resetsAt !== null && resetsAt > now && Number.isFinite(resetsAt) ? [resetsAt] : [],
    ),
  );
  const staleSamples = quotas.flatMap((result, index) =>
    result?.error && result.fetchedAt !== null && remaining[index] !== null ? [result.fetchedAt] : [],
  );
  return {
    remaining,
    totalLeft: known.reduce((sum, left) => sum + left, 0),
    capacity: known.length * 100,
    nextResetAt: futureResets.length ? Math.min(...futureResets) : undefined,
    staleSince: staleSamples.length ? Math.min(...staleSamples) : undefined,
  };
}
