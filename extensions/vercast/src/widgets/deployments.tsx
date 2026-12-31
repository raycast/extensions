import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  LocalStorage,
  Widget,
  getPreferenceValues,
  launchCommand,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { parseVercelResponse, FetchHeaders } from "../vercel";
import type { Deployment } from "../types";

type WidgetData = {
  production?: Deployment;
  preview?: Deployment;
};

async function fetchWidgetData(): Promise<WidgetData> {
  const token = getPreferenceValues<Preferences>().accessToken;
  if (!token) throw new Error("Add a Vercel access token in extension preferences");
  const teamId = await LocalStorage.getItem<string>("selectedTeamId");
  async function latestDeployment(target: "production" | "preview") {
    const params = new URLSearchParams({ target, limit: "1" });
    if (teamId) params.set("teamId", teamId);
    const response = await fetch(`https://api.vercel.com/v7/deployments?${params}`, {
      headers: FetchHeaders,
      signal: AbortSignal.timeout(15_000),
    });
    return (await parseVercelResponse<{ deployments: Deployment[] }>(response)).deployments[0];
  }
  const [production, preview] = await Promise.all([latestDeployment("production"), latestDeployment("preview")]);
  return { production, preview };
}

function stateIcon(state: string | undefined) {
  switch (state) {
    case "READY":
      return { source: Icon.CheckCircle, tintColor: Color.Green };
    case "BUILDING":
    case "INITIALIZING":
    case "QUEUED":
      return { source: Icon.CircleProgress50, tintColor: Color.Blue };
    case "ERROR":
    case "FAILED":
    case "CANCELED":
      return { source: Icon.XMarkCircle, tintColor: Color.Red };
    default:
      return { source: Icon.Circle, tintColor: Color.SecondaryText };
  }
}

function deploymentSubtitle(deployment?: Deployment): string {
  if (!deployment) return "No deployment found";
  const commit = deployment.meta?.githubCommitMessage?.split("\n")[0];
  return `${deployment.name}${commit ? ` · ${commit}` : ""}`;
}

export default function VercelDeploymentsWidget() {
  const {
    data: cachedData,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(fetchWidgetData, [], {
    onError: () => {},
  });
  const data = error ? undefined : cachedData;
  useEffect(() => {
    const timer = setInterval(() => void revalidate(), 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);
  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Open Deployments / Switch Team"
            icon={Icon.Globe}
            onAction={() => launchCommand({ name: "search-deployments", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't load Vercel deployments" : "No deployments found"}
        subtitle={error?.message}
      />
      {data &&
        (
          [
            ["production", "Production", data?.production],
            ["preview", "Preview", data?.preview],
          ] as const
        ).map(([id, title, deployment]) => (
          <Widget.List.Item
            key={id}
            id={`vercel-${id}`}
            title={title}
            subtitle={deploymentSubtitle(deployment)}
            icon={stateIcon(deployment?.readyState || deployment?.state)}
            accessories={[{ text: deployment?.readyState || deployment?.state || "No deployment" }]}
            actions={
              <ActionPanel>
                {deployment && <Action.OpenInBrowser title="Open Deployment" url={`https://${deployment.url}`} />}
                <Action
                  title="Open Deployments / Switch Team"
                  icon={Icon.Globe}
                  onAction={() => launchCommand({ name: "search-deployments", type: LaunchType.UserInitiated })}
                />
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            }
          />
        ))}
    </Widget.List>
  );
}
