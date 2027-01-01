import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { fetchLastDeploys } from "../last-deployments";
import {
  deploymentUrl,
  fetchWorkspaceUsage,
  fetchWorkspaces,
  hasApiToken,
  isProjectToken,
  railwayWebUrl,
  workspaceUsageUrl,
} from "../railway";
import { formatRelativeTime, formatUsd, getStatusDisplay, statusIcon } from "../utils";

export default function RailwayOverview() {
  if (!hasApiToken()) {
    return (
      <Widget.List
        isLoading={false}
        layout="rows"
        actions={
          <ActionPanel>
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Add a Railway API Token" subtitle="Set your token in the extension preferences" />
      </Widget.List>
    );
  }

  return <Overview />;
}

async function fetchDefaultWorkspaceUsage() {
  const [workspace] = await fetchWorkspaces();
  return workspace ? fetchWorkspaceUsage(workspace.id) : null;
}

function Overview() {
  const projectToken = isProjectToken();
  // Widget refreshes report errors on the card because they can't open toasts.
  const deployments = usePromise(fetchLastDeploys, [], { onError: () => undefined });
  const billing = usePromise(fetchDefaultWorkspaceUsage, [], { execute: !projectToken, onError: () => undefined });
  const last = deployments.error ? undefined : deployments.data?.[0];
  const usage = projectToken || billing.error ? undefined : billing.data;

  const usageActions = usage && (
    <ActionPanel>
      <Action.OpenInBrowser title="Open Usage in Railway" url={workspaceUsageUrl(usage.workspace.id)} />
      <Action
        title="Show Usage"
        onAction={() => launchCommand({ name: "railway-usage", type: LaunchType.UserInitiated })}
      />
    </ActionPanel>
  );

  return (
    <Widget.List
      isLoading={deployments.isLoading || (!projectToken && billing.isLoading)}
      layout="rows"
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Railway Dashboard" url={`${railwayWebUrl}/dashboard`} />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={async () => {
              await Promise.allSettled(
                projectToken ? [deployments.revalidate()] : [deployments.revalidate(), billing.revalidate()],
              );
            }}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="No Railway Data" subtitle="Refresh to load usage and deployments" />
      {usage ? (
        <Widget.List.Item
          id="usage"
          icon={Icon.BankNote}
          title="Current Usage"
          subtitle={usage.workspace.name}
          accessories={[{ text: formatUsd(usage.currentUsage) }]}
          actions={usageActions}
        />
      ) : projectToken ? (
        <Widget.List.Item
          id="usage-token"
          icon={Icon.Lock}
          title="Usage Unavailable"
          subtitle="Use an account or workspace token"
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : (
        !billing.isLoading && (
          <Widget.List.Item icon={Icon.BankNote} title={billing.error ? "Couldn't Load Usage" : "No Workspace Usage"} />
        )
      )}
      {last ? (
        <Widget.List.Item
          id={last.deployment.id}
          title={last.service.name}
          subtitle={formatRelativeTime(last.deployment.createdAt)}
          icon={{
            value: statusIcon(last.deployment.status),
            tooltip: `Last deploy · ${last.project.name} · ${last.environment.name}`,
          }}
          accessories={[{ text: getStatusDisplay(last.deployment.status).label }]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Open Deployment in Railway"
                url={deploymentUrl(last.project.id, last.service.id, last.environment.id, last.deployment.id)}
              />
            </ActionPanel>
          }
        />
      ) : (
        !deployments.isLoading && (
          <Widget.List.Item
            icon={Icon.Rocket}
            title={deployments.error ? "Couldn't Load Deployments" : "No Deployments Yet"}
          />
        )
      )}
      {usage && usage.estimatedBill !== null && (
        <Widget.List.Item
          id="estimated-bill"
          icon={Icon.LineChart}
          title="Estimated Bill"
          accessories={[{ text: formatUsd(usage.estimatedBill) }]}
          actions={usageActions}
        />
      )}
    </Widget.List>
  );
}
