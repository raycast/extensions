import {
  Action,
  ActionPanel,
  Icon,
  Widget,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { AuthenticationError, counts } from "../client";
import { showCommand } from "../launch";

function getCounts() {
  return counts(getPreferenceValues<Preferences>());
}

export default function AgentsWidget() {
  const { data, error, isLoading, revalidate } = usePromise(getCounts, [], {
    onError: () => undefined,
  });
  useEffect(() => {
    const timer = setInterval(revalidate, 15000);
    return () => clearInterval(timer);
  }, [revalidate]);

  const approvals = (
    <Action
      title="View Approvals"
      icon={Icon.Hourglass}
      onAction={() => showCommand("needs-approval")}
    />
  );
  const running = (
    <Action
      title="View Running Agents"
      icon={Icon.Play}
      onAction={() => showCommand("running-agents")}
    />
  );
  const search = (
    <Action
      title="Search Conversations"
      icon={Icon.MagnifyingGlass}
      onAction={() => showCommand("search-conversations")}
    />
  );
  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {search}
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
          <Action
            title="Configure OpenHands"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title="OpenHands Unavailable"
        subtitle={
          error instanceof AuthenticationError
            ? "Check the Session API Key."
            : "Check Agent Server settings."
        }
      />
      {!error && data && (
        <>
          <Widget.Stats.Item
            id="approval"
            title="Needs Approval"
            value={data.waiting?.toString() ?? "—"}
            tooltip={
              data.waiting === undefined
                ? "Approval count unavailable"
                : "OpenHands conversations waiting for confirmation"
            }
            actions={<ActionPanel>{approvals}</ActionPanel>}
          />
          <Widget.Stats.Item
            id="running"
            title="Running"
            value={data.running?.toString() ?? "—"}
            tooltip={
              data.running === undefined
                ? "Running count unavailable"
                : "OpenHands agents currently running"
            }
            actions={<ActionPanel>{running}</ActionPanel>}
          />
        </>
      )}
    </Widget.Stats>
  );
}
