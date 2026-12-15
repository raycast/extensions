import { Icon, MenuBarExtra, open, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { leadText, paceText, resetText, ringIcon, shownFigure } from "./lib/limits";
import { Limits } from "./lib/types";
import { vitals } from "./lib/vitals";

export default function AILimitsMenuBar() {
  const { data, isLoading, error, revalidate } = usePromise(() => vitals<Limits>(["limits"], 30_000));
  const lead = data?.plans
    .flatMap((plan) => plan.limits.map((limit) => ({ plan, limit })))
    .find(
      ({ plan, limit }) =>
        plan.tool === data.lead?.tool &&
        (data.lead?.account === undefined || plan.account === data.lead.account) &&
        limit.name === data.lead?.limit,
    );
  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={lead ? ringIcon(lead.limit, data?.shows) : Icon.Gauge}
      title={leadText(data) || undefined}
      tooltip="AI plan limits, from Vitals"
    >
      {error && <MenuBarExtra.Item title={error.message} icon={Icon.Warning} />}
      {(data?.plans ?? []).map((plan) => (
        <MenuBarExtra.Section
          key={`${plan.tool}-${plan.account}`}
          title={plan.plan ? `${plan.tool} · ${plan.plan}` : plan.tool}
        >
          {plan.limits.map((limit) => (
            <MenuBarExtra.Item
              key={limit.name}
              icon={ringIcon(limit, data?.shows)}
              title={`${limit.name}: ${shownFigure(limit, data?.shows)}`}
              subtitle={[resetText(limit), paceText(limit)].filter(Boolean).join(" · ")}
              onAction={() => open("vitals://open?tab=agents")}
            />
          ))}
        </MenuBarExtra.Section>
      ))}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Open Agents in Vitals"
          icon={Icon.AppWindow}
          onAction={() => open("vitals://open?tab=agents")}
        />
        <MenuBarExtra.Item
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
