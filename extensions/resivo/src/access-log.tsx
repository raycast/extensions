import { Action, ActionPanel, Icon, List } from "@raycast/api";

import { useMemo } from "react";
import { AccessLogDetails } from "./components/AccessLogDetails";
import { LoadErrorView } from "./components/LoadErrorView";
import { useAccessLogs } from "./resivoClient";
import { groupByDoor } from "./utils/accesslogData";

export default function Command() {
  const { data, isLoading, error, revalidate } = useAccessLogs();

  const doors = useMemo(() => groupByDoor(data ?? []), [data]);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search doors...">
      {error && !data?.length ? (
        <LoadErrorView title="Failed to load access logs" error={error} onRetry={revalidate} />
      ) : (
        <List.Section title="Doors">
          {doors.map((door) => (
            <List.Item
              key={door.deviceId}
              icon={Icon.ArrowRightCircle}
              title={door.deviceName}
              subtitle={`${door.items.length} items`}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Show Details"
                    target={<AccessLogDetails component={door.deviceName} logItems={door.items} />}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
