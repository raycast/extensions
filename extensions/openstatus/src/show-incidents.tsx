import { Action, ActionPanel, Color, Icon, List, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { incidentUrl, listIncidents, setIncidentStatus } from "./api/client";
import { Incident } from "./api/schema";

export default function ShowIncidents() {
  const {
    isLoading,
    data: incidents,
    mutate,
  } = useCachedPromise(listIncidents, [], {
    keepPreviousData: true,
    initialData: [],
  });

  async function updateIncident(incident: Incident, { status }: { status: "mitigated" | "resolved" }) {
    const toast = await showToast(
      Toast.Style.Animated,
      status === "mitigated" ? "Mitigating" : "Resolving",
      incident.title,
    );
    try {
      await mutate(setIncidentStatus(incident.id, status), {
        optimisticUpdate(data) {
          return data.map((i) =>
            i.id === incident.id
              ? { ...i, status, ...(status === "resolved" && { resolvedAt: new Date().toISOString() }) }
              : i,
          );
        },
      });
      toast.style = Toast.Style.Success;
      toast.title = status === "mitigated" ? "Mitigated" : "Resolved";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = status === "mitigated" ? "Could not mitigate" : "Could not resolve";
      toast.message = error instanceof Error ? error.message : undefined;
    }
  }

  const mitigateIcon = { source: Icon.Warning, tintColor: Color.Yellow };
  const resolveIcon = { source: Icon.Check, tintColor: Color.Green };

  return (
    <List isLoading={isLoading}>
      {incidents.map((incident) => {
        const accessories: List.Item.Accessory[] = [{ tag: incident.severity }];
        if (incident.status === "resolved" && incident.resolvedAt)
          accessories.push({
            icon: resolveIcon,
            date: new Date(incident.resolvedAt),
            tooltip: `Resolved At: ${incident.resolvedAt}`,
          });
        const canChange = !incident.closedAt;
        return (
          <List.Item
            key={incident.id}
            icon={
              incident.status === "resolved"
                ? resolveIcon
                : incident.status === "mitigated"
                  ? mitigateIcon
                  : incident.status === "open"
                    ? { source: Icon.Warning, tintColor: Color.Red }
                    : { source: Icon.Circle, tintColor: Color.SecondaryText }
            }
            title={incident.title}
            subtitle={`started: ${incident.startedAt}`}
            accessories={accessories}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="View Incident" url={incidentUrl(incident.id)} />
                {canChange && incident.status === "open" && (
                  <Action
                    icon={mitigateIcon}
                    title="Mitigate Incident"
                    onAction={() => updateIncident(incident, { status: "mitigated" })}
                  />
                )}
                {canChange && (incident.status === "open" || incident.status === "mitigated") && (
                  <Action
                    icon={resolveIcon}
                    title="Resolve Incident"
                    onAction={() => updateIncident(incident, { status: "resolved" })}
                  />
                )}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
