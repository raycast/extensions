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
import { cacheKey, getBaseUrl } from "./lib/jamf";
import { codeSpan, escapeInline, fenceSafe } from "./lib/format";

export default function JamfServerInfo() {
  const swallow = { onError: () => undefined };
  // Version needs only a valid token, so its failure is the true connection test.
  const {
    data: version,
    isLoading: vLoading,
    error: vError,
    revalidate: rVersion,
  } = useCachedPromise((_key: string) => getJamfProVersion(), [cacheKey("getJamfProVersion")]);
  const {
    data: infoCached,
    isLoading: infoLoading,
    error: infoError,
    revalidate: rInfo,
  } = useCachedPromise((_key: string) => getJamfProInformation(), [cacheKey("getJamfProInformation")], swallow);
  const {
    data: orgCached,
    isLoading: orgLoading,
    error: orgError,
    revalidate: rOrg,
  } = useCachedPromise((_key: string) => getActivationOrganization(), [cacheKey("getActivationOrganization")], swallow);
  const {
    data: computersCached,
    isLoading: cLoading,
    error: computersError,
    revalidate: rComputers,
  } = useCachedPromise((_key: string) => getComputerCount(), [cacheKey("getComputerCount")], swallow);
  const {
    data: managedCached,
    isLoading: managedLoading,
    error: managedError,
    revalidate: rManaged,
  } = useCachedPromise((_key: string) => getManagedComputerCount(), [cacheKey("getManagedComputerCount")], swallow);
  const {
    data: mobilesCached,
    isLoading: mLoading,
    error: mobilesError,
    revalidate: rMobiles,
  } = useCachedPromise((_key: string) => getMobileDeviceCount(), [cacheKey("getMobileDeviceCount")], swallow);
  const {
    data: groupsCached,
    isLoading: groupsLoading,
    error: groupsError,
    revalidate: rGroups,
  } = useCachedPromise((_key: string) => getGroupCounts(), [cacheKey("getGroupCounts")], swallow);
  const {
    data: policiesCached,
    isLoading: policiesLoading,
    error: policiesError,
    revalidate: rPolicies,
  } = useCachedPromise((_key: string) => getPolicyCount(), [cacheKey("getPolicyCount")], swallow);
  const {
    data: profilesCached,
    isLoading: profilesLoading,
    error: profilesError,
    revalidate: rProfiles,
  } = useCachedPromise(
    (_key: string) => getConfigurationProfileCount(),
    [cacheKey("getConfigurationProfileCount")],
    swallow,
  );
  const {
    data: usersCached,
    isLoading: usersLoading,
    error: usersError,
    revalidate: rUsers,
  } = useCachedPromise((_key: string) => getUserCount(), [cacheKey("getUserCount")], swallow);

  // A failed query shows — (or nothing), never the last saved value.
  const info = infoError ? undefined : infoCached;
  const org = orgError ? undefined : orgCached;
  const computers = computersError ? undefined : computersCached;
  const managed = managedError ? undefined : managedCached;
  const mobiles = mobilesError ? undefined : mobilesCached;
  const groups = groupsError ? undefined : groupsCached;
  const policies = policiesError ? undefined : policiesCached;
  const profiles = profilesError ? undefined : profilesCached;
  const users = usersError ? undefined : usersCached;

  // A missing Read privilege fails only its own value; say so instead of a bare "—".
  const partialFailure = [
    infoError,
    orgError,
    computersError,
    managedError,
    mobilesError,
    groupsError,
    policiesError,
    profilesError,
    usersError,
  ].some(Boolean);

  // An outage fails every query, so Retry reloads them all, not just the version.
  const retryAll = () =>
    [rVersion, rInfo, rOrg, rComputers, rManaged, rMobiles, rGroups, rPolicies, rProfiles, rUsers].forEach((r) => r());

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
        ...(partialFailure ? [``, `> Some details couldn't load. The API role may be missing a Read privilege.`] : []),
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
        vError || partialFailure ? (
          <ActionPanel>
            <ErrorActions onRetry={retryAll} />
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
