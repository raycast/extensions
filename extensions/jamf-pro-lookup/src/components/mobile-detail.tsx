import { ActionPanel, Color, Detail, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ErrorActions } from "./error-view";
import { cacheKey } from "../lib/jamf";
import { getMobileDeviceDetail } from "../lib/api";
import { getSites, idNameMap } from "../lib/locations";
import { MobileCommonActions, type MobileRef } from "./actions";
import {
  escapeInline,
  codeSpan,
  extensionAttributesMarkdown,
  formatDate,
  formatRam,
  orDash,
  relativeFromNow,
  fenceSafe,
} from "../lib/format";
import type { MobileDeviceInventory } from "../lib/types";

/** Mobile EA values arrive as string | string[] | undefined — normalize to string[]. */
function toValues(value?: string | string[]): string[] {
  if (Array.isArray(value)) return value;
  return value != null ? [value] : [];
}

/** Friendly OS name from the deviceType discriminator. */
function osName(deviceType?: string): string {
  switch ((deviceType ?? "").toLowerCase()) {
    case "ios":
      return "iOS";
    case "tvos":
      return "tvOS";
    case "watchos":
      return "watchOS";
    case "visionos":
      return "visionOS";
    default:
      return "OS";
  }
}

export function MobileDeviceDetail({ initial }: { initial: MobileRef }) {
  const {
    data: device,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(
    (_key: string, arg: string) => getMobileDeviceDetail(arg),
    [cacheKey("getMobileDeviceDetail"), initial.id],
  );

  const { data: sites } = useCachedPromise((_key: string) => getSites(), [cacheKey("getSites")], {
    initialData: [] as never[],
    onError: () => undefined,
  });

  const g = device?.general;
  // Some devices (e.g. Apple TV) report a security section with no values.
  // Only fields that render a tag count, so the Security row is never empty.
  const reported = device?.security;
  const hasSecurityData =
    reported?.activationLockEnabled != null ||
    reported?.passcodePresent != null ||
    reported?.dataProtected != null ||
    !!reported?.jailBreakDetected ||
    !!reported?.lostModeEnabled;
  const h = device?.hardware;
  const sec = device?.security;
  const net = device?.network;
  const loc = device?.userAndLocation;
  const siteName = g?.siteId ? idNameMap(sites).get(String(g.siteId)) : undefined;

  const name = g?.displayName ?? initial.name ?? "Mobile Device";
  const ref: MobileRef = {
    id: initial.id,
    name: g?.displayName ?? initial.name,
    serialNumber: h?.serialNumber ?? initial.serialNumber,
    udid: g?.udid ?? initial.udid,
    username: loc?.username ?? initial.username,
  };

  const markdown = error
    ? `# ${escapeInline(name)}\n\n> **Failed to load inventory.**\n\n\`\`\`\n${fenceSafe(error.message)}\n\`\`\`\n\nThe API Role may be missing the **Read Mobile Devices** privilege.`
    : buildMarkdown(name, device, isLoading);

  const battery = typeof h?.batteryLevel === "number" && h.batteryLevel > 0 ? `${h.batteryLevel}%` : undefined;
  const storage =
    h?.capacityMb && h.capacityMb > 0
      ? `${typeof h.usedSpacePercentage === "number" ? `${h.usedSpacePercentage}% used · ` : ""}${
          h.availableSpaceMb ? `${formatRam(h.availableSpaceMb)} free of ` : ""
        }${formatRam(h.capacityMb)}`
      : undefined;

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      navigationTitle={name}
      metadata={
        device && !error ? (
          <Detail.Metadata>
            <Detail.Metadata.Label
              title="Assigned User"
              icon={Icon.Person}
              text={
                loc?.realName
                  ? `${loc.realName}${loc?.username ? ` (${loc.username})` : ""}`
                  : (loc?.username ?? "Unassigned")
              }
            />
            <Detail.Metadata.Label title="Serial Number" text={orDash(h?.serialNumber)} />
            <Detail.Metadata.Label title="UDID" text={orDash(g?.udid)} />
            <Detail.Metadata.Label title="Asset Tag" text={orDash(g?.assetTag)} />
            <Detail.Metadata.Label
              title="Last Inventory"
              icon={Icon.Clock}
              text={`${formatDate(g?.lastInventoryUpdateDate)} (${relativeFromNow(g?.lastInventoryUpdateDate)})`}
            />
            {/* A field missing from the response is unknown, not "off", so its tag is left out. */}
            {g?.managed != null || g?.supervised != null ? (
              <Detail.Metadata.TagList title="Management">
                {g?.managed != null ? (
                  <Detail.Metadata.TagList.Item
                    text={g.managed ? "Managed" : "Unmanaged"}
                    color={g.managed ? Color.Green : Color.Red}
                  />
                ) : null}
                {g?.supervised != null ? (
                  <Detail.Metadata.TagList.Item
                    text={g.supervised ? "Supervised" : "Unsupervised"}
                    color={g.supervised ? Color.Green : Color.Yellow}
                  />
                ) : null}
              </Detail.Metadata.TagList>
            ) : (
              <Detail.Metadata.Label title="Management" text="—" />
            )}
            <Detail.Metadata.Separator />

            <Detail.Metadata.Label title="Model" icon={Icon.Mobile} text={orDash(h?.model)} />
            <Detail.Metadata.Label
              title="OS"
              icon={Icon.Cog}
              text={`${osName(device.deviceType)} ${orDash(g?.osVersion)}${g?.osBuild ? ` (${g.osBuild})` : ""}`}
            />
            {storage ? <Detail.Metadata.Label title="Storage" text={storage} /> : null}
            {battery ? <Detail.Metadata.Label title="Battery" text={battery} /> : null}
            {loc?.building || loc?.department || loc?.room || siteName ? (
              <>
                <Detail.Metadata.Separator />
                {siteName ? <Detail.Metadata.Label title="Site" icon={Icon.Globe} text={siteName} /> : null}
                {loc?.building ? (
                  <Detail.Metadata.Label title="Building" icon={Icon.Building} text={loc.building} />
                ) : null}
                {loc?.department ? <Detail.Metadata.Label title="Department" text={loc.department} /> : null}
                {loc?.room ? <Detail.Metadata.Label title="Room" text={loc.room} /> : null}
              </>
            ) : null}
            <Detail.Metadata.Separator />

            {!hasSecurityData ? (
              <Detail.Metadata.Label title="Security" text="—" />
            ) : (
              <Detail.Metadata.TagList title="Security">
                {/* A field missing from a partial response is unknown, not "off", so its tag is left out. */}
                {sec?.activationLockEnabled != null ? (
                  <Detail.Metadata.TagList.Item
                    text={sec.activationLockEnabled ? "Activation Lock On" : "Activation Lock Off"}
                    color={sec.activationLockEnabled ? Color.Orange : Color.SecondaryText}
                  />
                ) : null}
                {sec?.passcodePresent != null ? (
                  <Detail.Metadata.TagList.Item text={passcodeText(sec)} color={passcodeColor(sec)} />
                ) : null}
                {sec?.dataProtected != null ? (
                  <Detail.Metadata.TagList.Item
                    text={sec.dataProtected ? "Data Protection" : "No Data Protection"}
                    color={sec.dataProtected ? Color.Green : Color.Red}
                  />
                ) : null}
                {sec?.jailBreakDetected ? (
                  <Detail.Metadata.TagList.Item text="Jailbreak Detected" color={Color.Red} />
                ) : null}
                {sec?.lostModeEnabled ? <Detail.Metadata.TagList.Item text="Lost Mode" color={Color.Orange} /> : null}
              </Detail.Metadata.TagList>
            )}

            {net?.currentCarrierNetwork ? (
              <>
                <Detail.Metadata.Separator />
                <Detail.Metadata.Label title="Carrier" text={net.currentCarrierNetwork} />
              </>
            ) : null}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {error ? <ErrorActions onRetry={revalidate} /> : null}
          <MobileCommonActions device={ref} />
        </ActionPanel>
      }
    />
  );
}

function passcodeText(sec?: MobileDeviceInventory["security"]): string {
  if (!sec?.passcodePresent) return "No Passcode";
  if (sec.passcodeCompliant == null) return "Passcode Set";
  return sec.passcodeCompliant ? "Passcode Compliant" : "Passcode Non-Compliant";
}
function passcodeColor(sec?: MobileDeviceInventory["security"]): Color {
  if (!sec?.passcodePresent) return Color.Red;
  if (sec.passcodeCompliant == null) return Color.SecondaryText;
  return sec.passcodeCompliant ? Color.Green : Color.Yellow;
}

function buildMarkdown(name: string, d: MobileDeviceInventory | undefined, isLoading: boolean): string {
  if (!d) {
    return isLoading
      ? `# ${escapeInline(name)}\n\nLoading inventory…`
      : `# ${escapeInline(name)}\n\nDevice not found. It may have been deleted from Jamf Pro.`;
  }
  const loc = d.userAndLocation;
  const userName = loc?.realName;
  const userLine = userName
    ? `**${escapeInline(userName)}**${loc?.username ? ` · ${codeSpan(loc.username)}` : ""}`
    : loc?.username
      ? codeSpan(loc.username)
      : "_Unassigned_";
  const parts: string[] = [`# ${escapeInline(name)}`, userLine];

  const eas = (d.extensionAttributes ?? []).filter((ea) => ea.name);
  if (eas.length) {
    parts.push("## Extension Attributes");
    parts.push(extensionAttributesMarkdown(eas.map((ea) => ({ name: ea.name, values: toValues(ea.value) }))));
  }

  return parts.join("\n\n");
}
