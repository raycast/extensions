import { Action, ActionPanel, Color, Detail, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { getBaseUrl } from "../lib/jamf";
import { getConfigurationProfileDetail, configurationProfileConsoleUrl } from "../lib/api";
import { ScopeGroupActions } from "./group-members";
import { scopeSummary, scopeMarkdown } from "../lib/scope";
import { escapeInline, orDash, yesNo, fenceSafe } from "../lib/format";
import type { ConfigurationProfileDetailResponse } from "../lib/types";

type Profile = NonNullable<ConfigurationProfileDetailResponse["os_x_configuration_profile"]>;

export function ConfigProfileDetail({ id, name }: { id: string; name: string }) {
  const {
    data: profile,
    isLoading,
    error,
  } = useCachedPromise(
    (_tenant: string, arg: string) => getConfigurationProfileDetail(arg),
    [getBaseUrl(), id],
  );

  const g = profile?.general;
  const selfService = g?.distribution_method === "Make Available in Self Service";

  const markdown = error
    ? `# ${escapeInline(name)}\n\n> **Failed to load profile.**\n\n\`\`\`\n${fenceSafe(error.message)}\n\`\`\`\n\nThe API Role may be missing **Read macOS Configuration Profiles**.`
    : buildMarkdown(name, profile);

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      navigationTitle={name}
      metadata={
        profile && !error ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Level" text={orDash(g?.level)} />
            <Detail.Metadata.TagList title="Distribution">
              <Detail.Metadata.TagList.Item
                text={orDash(g?.distribution_method)}
                color={selfService ? Color.Blue : Color.Green}
              />
            </Detail.Metadata.TagList>
            <Detail.Metadata.Label title="User Removable" text={yesNo(g?.user_removable)} />
            <Detail.Metadata.Label title="Category" text={orDash(g?.category?.name)} />
            <Detail.Metadata.Label
              title="Redeploy on Update"
              text={orDash(g?.redeploy_on_update)}
            />
            <Detail.Metadata.Label title="UUID" text={orDash(g?.uuid)} />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label
              title="Scope"
              icon={Icon.Person}
              text={scopeSummary(profile?.scope)}
            />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Open in Jamf Pro"
            url={configurationProfileConsoleUrl(id)}
            icon={Icon.Globe}
            shortcut={{ modifiers: ["cmd"], key: "return" }}
          />
          <Action.CopyToClipboard title="Copy Profile Name" content={name} icon={Icon.Document} />
          {g?.uuid ? (
            <Action.CopyToClipboard title="Copy UUID" content={g.uuid} icon={Icon.Fingerprint} />
          ) : null}
          <ScopeGroupActions scope={profile?.scope} />
        </ActionPanel>
      }
    />
  );
}

function buildMarkdown(name: string, profile: Profile | undefined): string {
  if (!profile) return `# ${escapeInline(name)}\n\nLoading…`;
  const parts: string[] = [`# ${escapeInline(name)}`];
  if (profile.general?.description) parts.push(escapeInline(profile.general.description));
  parts.push(scopeMarkdown(profile.scope));
  return parts.filter(Boolean).join("\n\n");
}
