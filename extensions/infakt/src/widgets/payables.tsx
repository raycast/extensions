import { startOfToday } from "date-fns";

import { Widget } from "@raycast/api";

import { ActionsWidget } from "@/components/widgets/ActionsWidget";
import { useUnpaidCosts } from "@/hooks/useUnpaidCosts";
import { MAX_STATS, payables } from "@/utils/costs";
import { formatRoundPrice } from "@/utils/formatters";

export default function Payables() {
  const { unpaidCostsData, costsIsLoading, costsError, reloadCosts } = useUnpaidCosts();

  const stats = costsIsLoading && unpaidCostsData.length === 0 ? [] : payables(unpaidCostsData, startOfToday());

  return (
    <Widget.Stats isLoading={costsIsLoading} actions={<ActionsWidget documents="costs" onReload={reloadCosts} />}>
      {costsError ? <Widget.EmptyState title="Couldn't load costs" subtitle={costsError.message} /> : null}

      {(costsError ? [] : stats.slice(0, MAX_STATS)).map(({ title, amount, currency, tooltip }) => (
        <Widget.Stats.Item
          key={`${currency}-${title}`}
          title={title}
          value={formatRoundPrice(amount, currency)}
          tooltip={tooltip}
        />
      ))}
    </Widget.Stats>
  );
}
