import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { openMFlare } from "../mflare";
import { cardActions, QUIET } from "./chrome";
import { loadWorkerActivity } from "./load";
import { problemFrom, type WorkerRowModel } from "./present";

export default function WorkerActivity() {
  const account = getPreferenceValues<Preferences.Widgets.WorkerActivity>().account ?? "";
  const query = usePromise(loadWorkerActivity, [account], QUIET);
  const model = query.data?.ok ? query.data.model : undefined;
  const problem =
    query.data && !query.data.ok ? query.data.problem : query.error ? problemFrom(query.error, "Workers") : undefined;
  const empty = problem ?? model?.empty ?? { title: "Worker activity", subtitle: "Press Enter to open Workers." };

  return (
    <Widget.List
      isLoading={query.isLoading}
      layout={Widget.List.Layout.Rows}
      actions={cardActions({
        command: "workers",
        title: "Open Cloudflare Workers",
        onRefresh: query.revalidate,
        page: model ? { page: "deployments", accountId: model.accountId } : undefined,
        problem,
      })}
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {model
        ? model.rows.map((row) => (
            <Widget.List.Item
              key={row.id}
              id={row.id}
              title={row.title}
              subtitle={rowSubtitle(row)}
              icon={{
                value: { source: row.kind === "deployment" ? Icon.Rocket : Icon.Hammer, tintColor: rowColor(row) },
                tooltip: row.tooltip,
              }}
              accessories={rowAccessories(row)}
              actions={
                <ActionPanel>
                  <Action
                    title="Open in MFlare"
                    icon={Icon.AppWindow}
                    onAction={() =>
                      void openMFlare({
                        page: "deployments",
                        accountId: model.accountId,
                        worker: row.id,
                        activity: row.latest ?? undefined,
                      })
                    }
                  />
                  <Action.OpenInBrowser title="Open in Cloudflare Dashboard" url={row.dashboardUrl} />
                  <Action.CopyToClipboard title="Copy Worker Name" content={row.id} />
                </ActionPanel>
              }
            />
          ))
        : null}
    </Widget.List>
  );
}

function rowAccessories(row: WorkerRowModel): Widget.Accessory[] | undefined {
  const accessories: Widget.Accessory[] = [];
  if (row.stale) {
    accessories.push({ icon: { source: Icon.Clock, tintColor: Color.Orange }, tooltip: row.tooltip });
  }
  if (row.accessory) {
    accessories.push({ text: row.accessory, tooltip: row.tooltip });
  }
  return accessories.length > 0 ? accessories : undefined;
}

function rowSubtitle(row: WorkerRowModel): Widget.Text {
  if (row.tone === "failed" || row.tone === "running") return { value: row.subtitle, color: rowColor(row) };
  return row.subtitle;
}

function rowColor(row: WorkerRowModel): Color {
  if (row.tone === "failed") return Color.Red;
  if (row.tone === "running") return Color.Blue;
  if (row.tone === "ok") return Color.Green;
  return Color.SecondaryText;
}
