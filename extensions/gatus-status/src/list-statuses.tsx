import { List, Icon, ActionPanel, Action } from "@raycast/api";
import { useEffect } from "react";
import EndpointDetail from "./endpoint-detail";
import { getStatus, statusColors, useStatuses, type GatusEndpoint, type GatusResult } from "./gatus";

function getSubtitle(lastResult?: GatusResult): string {
  if (!lastResult) return "No data";
  if (lastResult.status) return `HTTP ${lastResult.status}`;
  return lastResult.success ? "OK" : "Failed";
}

export default function Command() {
  const { baseUrl, authToken, data, isLoading, error, revalidate } = useStatuses();

  useEffect(() => {
    const interval = setInterval(() => {
      revalidate();
    }, 30_000);

    return () => clearInterval(interval);
  }, [revalidate]);

  if (error) {
    return (
      <List>
        <List.EmptyView icon={Icon.ExclamationMark} title="Cannot contact Gatus" description={error.message} />
      </List>
    );
  }

  const groups = new Map<string, GatusEndpoint[]>();
  (data ?? []).forEach((endpoint) => {
    const groupName = endpoint.group || "Without group";
    if (!groups.has(groupName)) groups.set(groupName, []);
    groups.get(groupName)!.push(endpoint);
  });

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Searching endpoints">
      {[...groups.entries()].map(([groupName, endpoints]) => (
        <List.Section title={groupName} key={groupName}>
          {endpoints.map((endpoint) => {
            const lastResult = endpoint.results?.at(-1);
            const status = getStatus(endpoint);

            return (
              <List.Item
                key={endpoint.key}
                icon={{
                  source: Icon.Circle,
                  tintColor: statusColors[status],
                }}
                title={endpoint.name}
                subtitle={getSubtitle(lastResult)}
                accessories={[
                  {
                    tag: {
                      value: status,
                      color: statusColors[status],
                    },
                  },
                ]}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="See Details"
                      icon={Icon.Sidebar}
                      target={
                        <EndpointDetail
                          endpointKey={endpoint.key}
                          endpointName={endpoint.name}
                          baseUrl={baseUrl}
                          authToken={authToken}
                        />
                      }
                    />
                    <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}
