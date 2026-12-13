import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise, usePromise } from "@raycast/utils";
import { useState } from "react";

import { ErrorActions } from "./components/error-actions";
import { capitalize } from "./lib/format";
import { getClient, incidentIcon, incidentTitle } from "./lib/raycast";
import { Incident } from "./lib/types";

const KIND_LABELS: Record<string, string> = {
  check: "Outage",
  degraded: "Degraded",
  slo_burn: "SLO Burn",
};

export default function ActiveIncidents() {
  const [state, setState] = useState("active");
  const client = getClient();
  const { data: dashboardUrl } = usePromise(() => client.dashboardUrl(), [], { onError: () => undefined });
  const { data, error, isLoading, revalidate, mutate } = useCachedPromise(
    (s: string) => client.listIncidents(s, s === "active" ? 100 : 50),
    [state],
    { keepPreviousData: true, failureToastOptions: { title: "Could not load incidents" } },
  );

  async function run(incident: Incident, verb: string, call: () => Promise<Incident>) {
    const toast = await showToast({ style: Toast.Style.Animated, title: `${verb}…` });
    try {
      await mutate(call(), {
        optimisticUpdate: (list) =>
          (list ?? []).map((i) =>
            i.uid !== incident.uid
              ? i
              : verb === "Acknowledging"
                ? { ...i, acknowledgedAt: new Date().toISOString() }
                : verb === "Removing acknowledgement"
                  ? { ...i, acknowledgedAt: null }
                  : { ...i, state: "resolved" },
          ),
      });
      toast.style = Toast.Style.Success;
      toast.title = doneTitle(verb);
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, { title: `${verb} failed` });
    }
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search incidents"
      searchBarAccessory={
        <List.Dropdown tooltip="Incident state" onChange={setState} storeValue>
          <List.Dropdown.Item value="active" title="Active" />
          <List.Dropdown.Item value="resolved" title="Recently Resolved" />
        </List.Dropdown>
      }
    >
      {error && !data ? (
        <List.EmptyView
          icon={{ source: Icon.Warning, tintColor: Color.Red }}
          title="Could not load incidents"
          description={error.message}
          actions={<ErrorActions onRetry={revalidate} />}
        />
      ) : (
        <List.EmptyView
          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          title={state === "active" ? "No active incidents" : "No resolved incidents"}
          description={state === "active" ? "Everything is running fine." : undefined}
        />
      )}
      {(data ?? []).map((incident) => {
        const url = dashboardUrl ? `${dashboardUrl}/incidents/${incident.uid}` : undefined;
        const checkUrl = dashboardUrl && incident.checkUid ? `${dashboardUrl}/checks/${incident.checkUid}` : undefined;
        const accessories: List.Item.Accessory[] = [];
        if (incident.state === "active" && incident.acknowledgedAt) {
          accessories.push({ tag: { value: "Acknowledged", color: Color.Orange } });
        }
        accessories.push({ tag: KIND_LABELS[incident.kind] ?? capitalize(incident.kind) });
        accessories.push({
          date: new Date(incident.resolvedAt ?? incident.startedAt),
          tooltip: incident.resolvedAt
            ? `Resolved ${new Date(incident.resolvedAt).toLocaleString()}`
            : `Started ${new Date(incident.startedAt).toLocaleString()}`,
        });
        return (
          <List.Item
            key={incident.uid}
            icon={incidentIcon(incident)}
            title={incidentTitle(incident)}
            subtitle={incident.details?.failure_reason ?? incident.checkName ?? undefined}
            keywords={[
              incident.checkName,
              incident.checkSlug,
              incident.number ? `#${incident.number}` : undefined,
            ].filter((k): k is string => !!k)}
            accessories={accessories}
            actions={
              <ActionPanel>
                {url && <Action.OpenInBrowser title="Open in SolidPing" url={url} />}
                {incident.state === "active" && !incident.acknowledgedAt && (
                  <Action
                    title="Acknowledge"
                    icon={Icon.Eye}
                    onAction={() => run(incident, "Acknowledging", () => client.acknowledgeIncident(incident.uid))}
                  />
                )}
                {incident.state === "active" && incident.acknowledgedAt && (
                  <Action
                    title="Remove Acknowledgement"
                    icon={Icon.EyeDisabled}
                    onAction={() =>
                      run(incident, "Removing acknowledgement", () => client.unacknowledgeIncident(incident.uid))
                    }
                  />
                )}
                {incident.state === "active" && (
                  <Action
                    title="Resolve"
                    icon={Icon.CheckCircle}
                    style={Action.Style.Destructive}
                    shortcut={{
                      macOS: { modifiers: ["cmd", "shift"], key: "r" },
                      Windows: { modifiers: ["ctrl", "shift"], key: "r" },
                    }}
                    onAction={async () => {
                      const confirmed = await confirmAlert({
                        title: "Resolve this incident?",
                        message: "If the check is still failing, a new incident will open on its next failure.",
                        primaryAction: { title: "Resolve", style: Alert.ActionStyle.Destructive },
                      });
                      if (confirmed) await run(incident, "Resolving", () => client.resolveIncident(incident.uid));
                    }}
                  />
                )}
                <ActionPanel.Section>
                  {checkUrl && <Action.OpenInBrowser title="Open Check" icon={Icon.Heartbeat} url={checkUrl} />}
                  {url && (
                    <Action.CopyToClipboard
                      title="Copy Incident URL"
                      content={url}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  )}
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

function doneTitle(verb: string): string {
  switch (verb) {
    case "Acknowledging":
      return "Incident acknowledged";
    case "Removing acknowledgement":
      return "Acknowledgement removed";
    default:
      return "Incident resolved";
  }
}
