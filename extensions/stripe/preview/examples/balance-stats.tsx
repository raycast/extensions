/**
 * Harness self-test, not part of the extension: a Stats widget over the fixture balance, read the way a real widget
 * would (active profile from storage, client from `createStripeClient`). Render with
 * `npm run preview -- widget:preview/examples/balance-stats.tsx`.
 */
import { Action, ActionPanel, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getActiveProfileConfig } from "@src/utils/profile-storage";
import { createStripeClient } from "@src/lib/stripe-client";

const format = (amount: number, currency: string) => {
  const digits =
    new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  return new Intl.NumberFormat("en", { style: "currency", currency, notation: "compact" }).format(
    amount / 10 ** digits,
  );
};

export default function BalanceStats() {
  const { isLoading, data } = usePromise(async () => {
    const { activeProfile, activeEnvironment } = await getActiveProfileConfig();
    const key = activeEnvironment === "test" ? activeProfile?.testApiKey : activeProfile?.liveApiKey;
    if (!key) return undefined;
    return {
      balance: await createStripeClient(key).balance.retrieve(),
      profile: activeProfile?.name,
      env: activeEnvironment,
    };
  });
  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Balance in Dashboard" url="https://dashboard.stripe.com/balance" />
        </ActionPanel>
      }
    >
      {data?.balance.available.map((b, i) => (
        <Widget.Stats.Item
          key={b.currency}
          id={b.currency}
          title={`${b.currency.toUpperCase()} available`}
          value={format(b.amount, b.currency)}
          fraction={i === 0 ? 0.72 : undefined}
        />
      ))}
      <Widget.EmptyState title="No API key" subtitle="Add a key in Manage Stripe Accounts" />
    </Widget.Stats>
  );
}
