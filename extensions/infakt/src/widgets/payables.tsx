import { startOfToday } from "date-fns";

import { Widget } from "@raycast/api";

import { ActionsWidget } from "@/components/widgets/ActionsWidget";
import { useUnpaidCosts } from "@/hooks/useUnpaidCosts";
import { payables } from "@/utils/costs";
import { formatRoundPrice } from "@/utils/formatters";

export default function Payables() {
  const { unpaidCostsData, costsIsLoading, costsError, reloadCosts } = useUnpaidCosts();

  const stats = costsIsLoading && unpaidCostsData.length === 0 ? [] : payables(unpaidCostsData, startOfToday());

  return (
    <Widget.Stats isLoading={costsIsLoading} actions={<ActionsWidget documents="costs" onReload={reloadCosts} />}>
      {costsError ? <Widget.EmptyState title="Couldn't load costs" subtitle={costsError.message} /> : null}

      {(costsError ? [] : stats).map((stat) => (
        <Widget.Stats.Item
          key={`${stat.currency}-${stat.title}`}
          title={stat.title}
          value={"value" in stat ? stat.value : formatRoundPrice(stat.amount, stat.currency)}
          tooltip={stat.tooltip}
        />
      ))}
    </Widget.Stats>
  );
}
