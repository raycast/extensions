import { ActionPanel, Color, Detail, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ErrorActions } from "./components/error-view";
import {
  getJamfProVersion,
  getJamfProInformation,
  getActivationOrganization,
  getComputerCount,
  getManagedComputerCount,
  getMobileDeviceCount,
  getGroupCounts,
  getPolicyCount,
  getConfigurationProfileCount,
  getUserCount,
} from "./lib/api";
import { getBaseUrl } from "./lib/jamf";
import { codeSpan, escapeInline, fenceSafe } from "./lib/format";

export default function JamfServerInfo() {
  const swallow = { onError: () => undefined };
  // Version needs only a valid token, so its failure is the true connection test.
  const {
    data: version,
    isLoading: vLoading,
    error: vError,
    revalidate,
  } = useCachedPromise((_tenant: string) => getJamfProVersion(), [getBaseUrl()]);
  const { data: info, isLoading: infoLoading } = useCachedPromise(
    (_tenant: string) => getJamfProInformation(),
    [getBaseUrl()],
    swallow,
  );
  const { data: org, isLoading: orgLoading } = useCachedPromise(
    (_tenant: string) => getActivationOrganization(),
    [getBaseUrl()],
    swallow,
  );
  const { data: computers, isLoading: cLoading } = useCachedPromise(
    (_tenant: string) => getComputerCount(),
    [getBaseUrl()],
    swallow,
  );
  const { data: managed, isLoading: managedLoading } = useCachedPromise(
    (_tenant: string) => getManagedComputerCount(),
    [getBaseUrl()],
    swallow,
  );
  const { data: mobiles, isLoading: mLoading } = useCachedPromise(
    (_tenant: string) => getMobileDeviceCount(),
    [getBaseUrl()],
    swallow,
  );
  const { data: groups, isLoading: groupsLoading } = useCachedPromise(
    (_tenant: string) => getGroupCounts(),
    [getBaseUrl()],
    swallow,
  );
  const { data: policies, isLoading: policiesLoading } = useCachedPromise(
    (_tenant: string) => getPolicyCount(),
    [getBaseUrl()],
    swallow,
  );
  const { data: profiles, isLoading: profilesLoading } = useCachedPromise(
    (_tenant: string) => getConfigurationProfileCount(),
    [getBaseUrl()],
    swallow,
  );
  const { data: users, isLoading: usersLoading } = useCachedPromise(
    (_tenant: string) => getUserCount(),
    [getBaseUrl()],
    swallow,
  );

  const server = getBaseUrl();
  const num = (n?: number) => (typeof n === "number" ? n.toLocaleString() : "—");

  // Unmanaged is only meaningful once both totals are in.
  const unmanaged =
    typeof computers === "number" && typeof managed === "number" ? Math.max(computers - managed, 0) : undefined;

  const computerGroups = groups !== undefined ? groups.computerSmart + groups.computerStatic : undefined;
  const mobileGroups = groups !== undefined ? groups.mobileSmart + groups.mobileStatic : undefined;

  const markdown = vError
    ? `# Jamf Pro\n\n> **Couldn't reach Jamf Pro.**\n\n\`\`\`\n${fenceSafe(vError.message)}\n\`\`\`\n\nCheck the Jamf Pro URL and API credentials in preferences.`
    : [
        `# Jamf Pro`,
        `${org ? `**${escapeInline(org)}** · ` : ""}version ${escapeInline(version ?? "…")}`,
        codeSpan(server),
        ``,
        `## Inventory`,
        (managed !== undefined ? `- **${num(managed)}** managed computers` : `- **${num(computers)}** computers`) +
          (unmanaged ? ` · ${num(unmanaged)} unmanaged` : ``),
        `- **${num(mobiles)}** mobile devices`,
        ``,
        `## Catalog`,
        `- **${num(policies)}** policies · **${num(profiles)}** configuration profiles`,
        `- **${num(computerGroups)}** computer groups · **${num(mobileGroups)}** mobile device groups`,
        `- **${num(users)}** inventory users`,
      ].join("\n");

  const features: Array<[string, boolean | undefined]> = [
    ["Automated Enrollment", info?.depAccountEnabled],
    ["Volume Purchasing", info?.vppTokenEnabled],
    ["Patch Management", info?.patchEnabled],
    ["SSO (SAML)", info?.ssoSamlEnabled],
    ["SMTP", info?.smtpEnabled],
    ["Cloud Deployments", info?.cloudDeploymentsEnabled],
  ];
  const enabledFeatures = features.filter(([, on]) => on).map(([label]) => label);

  const groupText = (smart?: number, count?: number) =>
    count === undefined
      ? "—"
      : `${count.toLocaleString()}` +
        (smart !== undefined ? ` (${smart.toLocaleString()} smart · ${(count - smart).toLocaleString()} static)` : ``);

  return (
    <Detail
      isLoading={
        vLoading ||
        cLoading ||
        mLoading ||
        infoLoading ||
        orgLoading ||
        managedLoading ||
        groupsLoading ||
        policiesLoading ||
        profilesLoading ||
        usersLoading
      }
      markdown={markdown}
      actions={
        vError ? (
          <ActionPanel>
            <ErrorActions onRetry={revalidate} />
          </ActionPanel>
        ) : undefined
      }
      metadata={
        vError ? undefined : (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Server" icon={Icon.Globe} text={server} />
            <Detail.Metadata.Label title="Version" text={version ?? "—"} />
            {org ? <Detail.Metadata.Label title="Organization" text={org} /> : null}
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label
              title="Managed Computers"
              icon={Icon.Desktop}
              text={unmanaged !== undefined ? `${num(managed)} of ${num(computers)}` : num(managed)}
            />
            {unmanaged ? (
              <Detail.Metadata.Label
                title="Unmanaged"
                icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
                text={num(unmanaged)}
              />
            ) : null}
            <Detail.Metadata.Label title="Mobile Devices" icon={Icon.Mobile} text={num(mobiles)} />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="Policies" icon={Icon.Gear} text={num(policies)} />
            <Detail.Metadata.Label title="Configuration Profiles" icon={Icon.Document} text={num(profiles)} />
            <Detail.Metadata.Label
              title="Computer Groups"
              icon={Icon.TwoPeople}
              text={groupText(groups?.computerSmart, computerGroups)}
            />
            <Detail.Metadata.Label
              title="Mobile Device Groups"
              icon={Icon.TwoPeople}
              text={groupText(groups?.mobileSmart, mobileGroups)}
            />
            <Detail.Metadata.Label title="Inventory Users" icon={Icon.Person} text={num(users)} />
            {info ? (
              <>
                <Detail.Metadata.Separator />
                {enabledFeatures.length ? (
                  <Detail.Metadata.TagList title="Enabled Features">
                    {enabledFeatures.map((label) => (
                      <Detail.Metadata.TagList.Item key={label} text={label} color={Color.Green} />
                    ))}
                  </Detail.Metadata.TagList>
                ) : (
                  <Detail.Metadata.Label title="Enabled Features" text="None" />
                )}
              </>
            ) : null}
          </Detail.Metadata>
        )
      }
    />
  );
}
