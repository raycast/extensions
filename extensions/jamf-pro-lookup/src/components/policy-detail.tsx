import { Action, ActionPanel, Color, Detail, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ErrorActions } from "./error-view";
import { cacheKey } from "../lib/jamf";
import { getPolicyDetail, policyConsoleUrl } from "../lib/api";
import { ScopeGroupActions } from "./group-members";
import { scopeSummary, scopeMarkdown } from "../lib/scope";
import { escapeInline, orDash, fenceSafe } from "../lib/format";
import type { PolicyDetailResponse } from "../lib/types";

type Policy = NonNullable<PolicyDetailResponse["policy"]>;

/** Enabled MDM/policy triggers as human-readable labels. */
function triggerList(g: Policy["general"]): string[] {
  const t: string[] = [];
  if (g?.trigger_checkin) t.push("Check-in");
  if (g?.trigger_startup) t.push("Startup");
  if (g?.trigger_login) t.push("Login");
  if (g?.trigger_logout) t.push("Logout");
  if (g?.trigger_network_state_changed) t.push("Network State Change");
  if (g?.trigger_enrollment_complete) t.push("Enrollment Complete");
  if (g?.trigger_other) t.push(`Custom: ${g.trigger_other}`);
  return t;
}

export function PolicyDetail({ id, name }: { id: string; name: string }) {
  const {
    data: policy,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise((_key: string, arg: string) => getPolicyDetail(arg), [cacheKey("getPolicyDetail"), id]);

  const g = policy?.general;
  const scope = policy?.scope;
  const packages = policy?.package_configuration?.packages ?? [];
  const scripts = policy?.scripts ?? [];
  const triggers = triggerList(g);
  const selfService = !!policy?.self_service?.use_for_self_service;
  const noTriggers = selfService ? "None (Self Service only)" : "None";

  const markdown = error
    ? `# ${escapeInline(name)}\n\n> **Failed to load policy.**\n\n\`\`\`\n${fenceSafe(error.message)}\n\`\`\`\n\nThe API Role may be missing **Read Policies**.`
    : buildMarkdown(name, policy, triggers, noTriggers);

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      navigationTitle={name}
      metadata={
        policy && !error ? (
          <Detail.Metadata>
            <Detail.Metadata.TagList title="Status">
              <Detail.Metadata.TagList.Item
                text={g?.enabled == null ? "Unknown" : g.enabled ? "Enabled" : "Disabled"}
                color={g?.enabled ? Color.Green : Color.SecondaryText}
              />
            </Detail.Metadata.TagList>
            <Detail.Metadata.Label title="Frequency" text={orDash(g?.frequency)} />
            <Detail.Metadata.Label title="Category" text={orDash(g?.category?.name)} />
            <Detail.Metadata.Label title="Triggers" text={triggers.length ? triggers.join(", ") : noTriggers} />
            <Detail.Metadata.TagList title="Self Service">
              <Detail.Metadata.TagList.Item
                text={selfService ? "Available" : "Not Available"}
                color={selfService ? Color.Blue : Color.SecondaryText}
              />
            </Detail.Metadata.TagList>
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="Scope" icon={Icon.Person} text={scopeSummary(scope)} />
            <Detail.Metadata.Label title="Packages" text={`${packages.length}`} />
            <Detail.Metadata.Label title="Scripts" text={`${scripts.length}`} />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {error ? <ErrorActions onRetry={revalidate} /> : null}
          <Action.OpenInBrowser title="Open in Jamf Pro" url={policyConsoleUrl(id)} icon={Icon.Globe} />
          <Action.CopyToClipboard title="Copy Policy Name" content={name} icon={Icon.Document} />
          <ScopeGroupActions scope={policy?.scope} />
        </ActionPanel>
      }
    />
  );
}

function buildMarkdown(name: string, policy: Policy | undefined, triggers: string[], noTriggers: string): string {
  if (!policy) return `# ${escapeInline(name)}\n\nLoading…`;
  const parts: string[] = [`# ${escapeInline(name)}`];

  parts.push("## Triggers");
  parts.push(triggers.length ? triggers.map((t) => `- ${escapeInline(t)}`).join("\n") : `_${noTriggers}._`);

  parts.push(scopeMarkdown(policy.scope));

  const packages = (policy.package_configuration?.packages ?? []).filter((p) => p.name);
  if (packages.length) {
    parts.push(`## Packages (${packages.length})`);
    parts.push(packages.map((p) => `- ${escapeInline(p.name ?? "")}`).join("\n"));
  }
  const scripts = (policy.scripts ?? []).filter((s) => s.name);
  if (scripts.length) {
    parts.push(`## Scripts (${scripts.length})`);
    parts.push(scripts.map((s) => `- ${escapeInline(s.name ?? "")}`).join("\n"));
  }
  return parts.filter(Boolean).join("\n\n");
}
