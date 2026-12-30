import { getAccessToken, usePromise, OAuthService } from "@raycast/utils";
import { WebClient } from "@slack/web-api";
import { confirmAlert } from "@raycast/api";
import { SlackStatusData, SlackWorkspace } from "./types";
import {
  AdditionalWorkspace,
  PRIMARY_WORKSPACE_ID,
  describeSlackError,
  getClientForToken,
  isWorkspaceEnabled,
  loadAdditionalWorkspaces,
  loadDisabledWorkspaceIds,
} from "./workspaces";

let webClient: WebClient;

export function useSlack() {
  const { token } = getAccessToken();
  webClient = webClient ?? new WebClient(token);
  return webClient;
}

async function fetchPrimaryProfileAndDndInfo(slack: WebClient, slackAuth: OAuthService) {
  const profileResponse = await slack.users.profile.get();
  if (!profileResponse.ok) {
    throw Error("Failed to fetch profile");
  }

  let dndResponse;
  let dndCalled = false;

  while (!dndCalled) {
    try {
      dndResponse = await slack.dnd.info();
      dndCalled = true;
      if (!dndResponse.ok) {
        throw Error("Failed to fetch DND info");
      }
    } catch (error: unknown) {
      // We added new scopes for DND. Old installs don't automatically upgrade scopes.
      // The `instanceof` is a type guard.
      if (!(error instanceof Error) || !error.message.includes("missing_scope")) {
        throw error;
      }

      // We don't care about the response. The user *needs* to reconnect.
      // There's no option for a cancel-less alert AFAIK.
      await confirmAlert({
        title: "Missing permissions after upgrade",
        message: "Reconnect your Slack account to get the right permissions.",
      });

      await slackAuth.client.removeTokens();
      await slackAuth.authorize();
      // The loop will re-attempt the DND call.
    }
  }

  return {
    profile: profileResponse.profile,
    dnd: dndResponse,
  };
}

async function fetchAdditionalWorkspace(workspace: AdditionalWorkspace, enabled: boolean): Promise<SlackWorkspace> {
  const client = getClientForToken(workspace.token);
  const [profileResult, dndResult] = await Promise.allSettled([client.users.profile.get(), client.dnd.info()]);

  return {
    id: workspace.teamId,
    name: workspace.name,
    isPrimary: false,
    enabled,
    client,
    profile: profileResult.status === "fulfilled" ? profileResult.value.profile : undefined,
    dnd: dndResult.status === "fulfilled" ? dndResult.value : undefined,
    error: profileResult.status === "rejected" ? describeSlackError(profileResult.reason) : undefined,
  };
}

export function useSlackWorkspaces(slackAuth: OAuthService) {
  const slack = useSlack();

  return usePromise(async (): Promise<SlackStatusData> => {
    const [additional, disabledIds] = await Promise.all([loadAdditionalWorkspaces(), loadDisabledWorkspaceIds()]);

    const [primaryResult, primaryTeam, additionalWorkspaces] = await Promise.all([
      // With additional workspaces, a failing main workspace mustn't hide the healthy ones.
      fetchPrimaryProfileAndDndInfo(slack, slackAuth).then(
        (info) => ({ info, error: undefined }),
        (error: unknown) => {
          if (additional.length === 0) {
            throw error;
          }
          return { info: undefined, error: describeSlackError(error) };
        },
      ),
      // The workspace name is only shown once there's more than one workspace.
      additional.length > 0 ? slack.auth.test().catch(() => undefined) : undefined,
      Promise.all(
        additional.map((workspace) =>
          fetchAdditionalWorkspace(workspace, isWorkspaceEnabled(workspace.teamId, disabledIds, additional.length)),
        ),
      ),
    ]);

    const primary: SlackWorkspace = {
      id: PRIMARY_WORKSPACE_ID,
      name: primaryTeam?.team ?? "Main Workspace",
      isPrimary: true,
      enabled: isWorkspaceEnabled(PRIMARY_WORKSPACE_ID, disabledIds, additional.length),
      client: slack,
      profile: primaryResult.info?.profile,
      dnd: primaryResult.info?.dnd,
      error: primaryResult.error,
    };

    return { workspaces: [primary, ...additionalWorkspaces] };
  });
}
