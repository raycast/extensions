import { Action, ActionPanel, Color, getPreferenceValues, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { openMFlare, type Service } from "../mflare";
import { cardActions, QUIET } from "./chrome";
import { loadUsageQuotas } from "./load";
import { problemFrom, type GaugeTone } from "./present";

const SERVICE_ICONS: Record<Service, string> = {
  workers: "service-workers.svg",
  durable_objects: "service-durable-objects.svg",
  kv: "service-kv.svg",
  r2: "service-r2.svg",
  d1: "service-d1.svg",
  browser_run: "service-browser-run.svg",
  stream: "service-stream.svg",
};

export default function UsageQuotas() {
  const account = getPreferenceValues<Preferences.Widgets.UsageQuotas>().account ?? "";
  const query = usePromise(loadUsageQuotas, [account], QUIET);
  const model = query.data?.ok ? query.data.model : undefined;
  const problem =
    query.data && !query.data.ok ? query.data.problem : query.error ? problemFrom(query.error, "Usage") : undefined;
  const empty = problem ?? model?.empty ?? { title: "Usage quotas", subtitle: "Press Enter to open Usage." };

  return (
    <Widget.Gauges
      isLoading={query.isLoading}
      actions={cardActions({
        command: "usage",
        title: "Open Cloudflare Usage",
        onRefresh: query.revalidate,
        page: model ? { page: "usage", accountId: model.accountId } : undefined,
        problem,
      })}
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {model
        ? model.gauges.map((gauge) => (
            <Widget.Gauges.Item
              key={gauge.id}
              id={gauge.id}
              title={gauge.title}
              subtitle={gauge.subtitle}
              value={gauge.value}
              fraction={gauge.fraction}
              color={toneColor(gauge.tone)}
              icon={{ source: SERVICE_ICONS[gauge.service], tintColor: toneColor(gauge.tone) ?? Color.SecondaryText }}
              isStale={gauge.stale}
              tooltip={gauge.tooltip}
              actions={
                <ActionPanel>
                  <Action
                    title="Open in MFlare"
                    icon={Icon.AppWindow}
                    onAction={() => void openMFlare({ page: "usage", accountId: model.accountId })}
                  />
                  <Action
                    title="Open Cloudflare Usage"
                    icon={Icon.AppWindowList}
                    onAction={() => void launchCommand({ name: "usage", type: LaunchType.UserInitiated })}
                  />
                  <Action.CopyToClipboard title="Copy Usage" content={gauge.copyText} />
                </ActionPanel>
              }
            />
          ))
        : null}
    </Widget.Gauges>
  );
}

function toneColor(tone: GaugeTone): Color | undefined {
  if (tone === "exceeded") return Color.Red;
  if (tone === "warning") return Color.Yellow;
  if (tone === "billed") return Color.Orange;
  return undefined;
}
