import { Action, ActionPanel, Color, Detail, Icon, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { ErrorActions } from "./error-view";
import { cacheKey } from "../lib/jamf";
import { getComputerDetail, getCommandQueue } from "../lib/api";
import { getBuildings, getDepartments, idNameMap } from "../lib/locations";
import { CommonActions, type ComputerRef } from "./actions";
import { GroupsList, ProfilesList } from "./related";
import {
  escapeInline,
  codeSpan,
  extensionAttributesMarkdown,
  formatDate,
  formatRam,
  isEncrypted,
  truncate,
  orDash,
  relativeFromNow,
  yesNo,
  fenceSafe,
} from "../lib/format";
import { computerHealthFlags } from "../lib/health";
import type { ComputerInventory } from "../lib/types";

/** green = good/secure · yellow = attention · red = bad/insecure · grey = unknown. */
function onOffColor(status?: string): Color {
  if (!status) return Color.SecondaryText;
  if (isEncrypted(status)) return Color.Green;
  if (/progress|converting|pending/i.test(status)) return Color.Yellow;
  return Color.Red;
}
/** Readable form of a raw Jamf enum, e.g. BOOT_ENCRYPTED → "Boot Encrypted". */
function humanize(raw: string): string {
  return raw
    .toLowerCase()
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

const NOT_REPORTED = /^(not_collected|not_available|not_applicable|unknown)$/i;

const FILEVAULT_LABELS: Record<string, [string, Color]> = {
  ALL_ENCRYPTED: ["All Encrypted", Color.Green],
  BOOT_ENCRYPTED: ["Boot Encrypted", Color.Green],
  ENCRYPTED: ["Encrypted", Color.Green],
  SOME_ENCRYPTED: ["Some Encrypted", Color.Yellow],
  ENCRYPTING: ["Encrypting", Color.Yellow],
  ENCRYPTING_PAUSED: ["Encrypting (Paused)", Color.Yellow],
  RESTART_NEEDED: ["Restart Needed", Color.Yellow],
  OPTIMIZING: ["Optimizing", Color.Yellow],
  DECRYPTING: ["Decrypting", Color.Red],
  DECRYPTING_PAUSED: ["Decrypting (Paused)", Color.Red],
  DECRYPTED: ["Decrypted", Color.Red],
  NOT_ENCRYPTED: ["Not Encrypted", Color.Red],
  UNENCRYPTED: ["Not Encrypted", Color.Red],
  INELIGIBLE: ["Ineligible", Color.SecondaryText],
};

const GATEKEEPER_LABELS: Record<string, [string, Color]> = {
  APP_STORE_AND_IDENTIFIED_DEVELOPERS: ["Identified Developers", Color.Green],
  APP_STORE: ["App Store Only", Color.Green],
  DISABLED: ["Disabled", Color.Red],
};

/**
 * Short tag for a security status. Jamf reports these as enums, some too long
 * for the sidebar, so known values get a short label and the rest are
 * humanized and capped.
 */
function statusTag(
  raw: string | undefined,
  labels: Record<string, [string, Color]> = {},
): { text: string; color: Color } {
  if (!raw) return { text: "—", color: Color.SecondaryText };
  const known = labels[raw.toUpperCase()];
  if (known) return { text: known[0], color: known[1] };
  if (NOT_REPORTED.test(raw)) return { text: humanize(raw), color: Color.SecondaryText };
  return { text: truncate(humanize(raw), 22), color: onOffColor(raw) };
}

function escrowColor(status?: string): Color {
  if (!status) return Color.SecondaryText;
  if (/valid/i.test(status) && !/invalid/i.test(status)) return Color.Green;
  if (/unknown/i.test(status)) return Color.Yellow;
  return Color.Red;
}
function boolColor(v: boolean | undefined, warnWhenFalse = false): Color {
  if (v === undefined) return Color.SecondaryText;
  if (v) return Color.Green;
  return warnWhenFalse ? Color.Yellow : Color.Red;
}

function fileVaultStatus(c: ComputerInventory): string | undefined {
  return (
    c.operatingSystem?.fileVault2Status ?? c.diskEncryption?.bootPartitionEncryptionDetails?.partitionFileVault2State
  );
}

export function ComputerDetail({ initial }: { initial: ComputerRef }) {
  const {
    data: computer,
    isLoading: detailLoading,
    error,
    revalidate,
  } = useCachedPromise(
    (_key: string, arg: string) => getComputerDetail(arg),
    [cacheKey("getComputerDetail"), initial.id],
  );

  const {
    data: queue,
    isLoading: queueLoading,
    error: queueError,
    revalidate: retryQueue,
  } = useCachedPromise((_key: string, arg: string) => getCommandQueue(arg), [cacheKey("getCommandQueue"), initial.id], {
    // The command queue is a nice-to-have; a failure here must not blank the view.
    onError: () => undefined,
  });

  // Resolve numeric building/department ids → names. Degrade to ids on failure.
  const swallow = { initialData: [] as never[], onError: () => undefined };
  const { data: buildings } = useCachedPromise((_key: string) => getBuildings(), [cacheKey("getBuildings")], swallow);
  const { data: departments } = useCachedPromise(
    (_key: string) => getDepartments(),
    [cacheKey("getDepartments")],
    swallow,
  );
  const buildingId = computer?.userAndLocation?.buildingId;
  const departmentId = computer?.userAndLocation?.departmentId;
  const buildingName = buildingId ? (idNameMap(buildings).get(String(buildingId)) ?? `#${buildingId}`) : undefined;
  const departmentName = departmentId
    ? (idNameMap(departments).get(String(departmentId)) ?? `#${departmentId}`)
    : undefined;

  const g = computer?.general;
  const h = computer?.hardware;
  const os = computer?.operatingSystem;
  const sec = computer?.security;
  const disk = computer?.diskEncryption;
  const loc = computer?.userAndLocation;
  const realName = loc?.realname ?? loc?.realName;

  const name = g?.name ?? initial.name ?? "Computer";
  const ref: ComputerRef = {
    id: initial.id,
    name: g?.name ?? initial.name,
    serialNumber: h?.serialNumber ?? initial.serialNumber,
    udid: computer?.udid ?? initial.udid,
    username: loc?.username ?? initial.username,
    realName: realName ?? initial.realName,
  };

  const groupCount = (computer?.groupMemberships ?? []).filter((gr) => gr.groupName).length;
  const profileCount = (computer?.configurationProfiles ?? []).filter((p) => p.displayName).length;

  const markdown = error
    ? `# ${escapeInline(name)}\n\n> **Failed to load inventory.**\n\n\`\`\`\n${fenceSafe(error.message)}\n\`\`\`\n\nThe API Role may be missing a required **Read** privilege.`
    : buildMarkdown(name, computer, loc, queue, queueError);

  const fv = computer ? fileVaultStatus(computer) : undefined;

  return (
    <Detail
      isLoading={detailLoading || queueLoading}
      markdown={markdown}
      navigationTitle={name}
      metadata={
        computer && !error ? (
          <Detail.Metadata>
            <Detail.Metadata.Label
              title="Assigned User"
              icon={Icon.Person}
              text={
                realName ? `${realName}${loc?.username ? ` (${loc.username})` : ""}` : (loc?.username ?? "Unassigned")
              }
            />
            <Detail.Metadata.Label title="Serial Number" text={orDash(h?.serialNumber)} />
            <Detail.Metadata.Label title="Asset Tag" text={orDash(g?.assetTag)} />
            <Detail.Metadata.Label
              title="Last Check-in"
              icon={Icon.Clock}
              text={`${formatDate(g?.lastContactTime)} (${relativeFromNow(g?.lastContactTime)})`}
            />
            <Detail.Metadata.Label title="Last Inventory" text={formatDate(g?.reportDate)} />
            {/* A field missing from the response is unknown, not "off", so its tag is left out. */}
            {[g?.remoteManagement?.managed, g?.supervised, g?.mdmCapable?.capable].some((v) => v != null) ? (
              <Detail.Metadata.TagList title="Management">
                {g?.remoteManagement?.managed != null ? (
                  <Detail.Metadata.TagList.Item
                    text={g.remoteManagement.managed ? "Managed" : "Unmanaged"}
                    color={boolColor(g.remoteManagement.managed)}
                  />
                ) : null}
                {g?.supervised != null ? (
                  <Detail.Metadata.TagList.Item
                    text={g.supervised ? "Supervised" : "Unsupervised"}
                    color={boolColor(g.supervised, true)}
                  />
                ) : null}
                {g?.mdmCapable?.capable != null ? (
                  <Detail.Metadata.TagList.Item
                    text={g.mdmCapable.capable ? "MDM Capable" : "Not MDM Capable"}
                    color={boolColor(g.mdmCapable.capable)}
                  />
                ) : null}
              </Detail.Metadata.TagList>
            ) : (
              <Detail.Metadata.Label title="Management" text="—" />
            )}
            <Detail.Metadata.Label title="Group Memberships" icon={Icon.TwoPeople} text={`${groupCount}`} />
            <Detail.Metadata.Label title="Configuration Profiles" icon={Icon.Document} text={`${profileCount}`} />
            <Detail.Metadata.Separator />

            <Detail.Metadata.Label
              title="Model"
              icon={h?.appleSilicon ? Icon.MemoryChip : Icon.ComputerChip}
              text={orDash(h?.model)}
            />
            <Detail.Metadata.Label title="Chip" text={orDash(h?.processorType)} />
            <Detail.Metadata.Label title="Memory" text={formatRam(h?.totalRamMegabytes)} />
            <Detail.Metadata.Label
              title="OS"
              icon={Icon.Cog}
              text={`${orDash(os?.name)} ${orDash(os?.version)}${os?.build ? ` (${os.build})` : ""}`}
            />
            {buildingName || departmentName || loc?.room || g?.site?.name ? (
              <>
                <Detail.Metadata.Separator />
                {g?.site?.name ? <Detail.Metadata.Label title="Site" icon={Icon.Globe} text={g.site.name} /> : null}
                {buildingName ? (
                  <Detail.Metadata.Label title="Building" icon={Icon.Building} text={buildingName} />
                ) : null}
                {departmentName ? <Detail.Metadata.Label title="Department" text={departmentName} /> : null}
                {loc?.room ? <Detail.Metadata.Label title="Room" text={loc.room} /> : null}
              </>
            ) : null}
            <Detail.Metadata.Separator />

            <Detail.Metadata.TagList title="FileVault">
              <Detail.Metadata.TagList.Item {...statusTag(fv, FILEVAULT_LABELS)} />
            </Detail.Metadata.TagList>
            {disk?.individualRecoveryKeyValidityStatus ? (
              <Detail.Metadata.TagList title="Recovery Key Escrow">
                <Detail.Metadata.TagList.Item
                  text={disk.individualRecoveryKeyValidityStatus}
                  color={escrowColor(disk.individualRecoveryKeyValidityStatus)}
                />
              </Detail.Metadata.TagList>
            ) : null}
            <Detail.Metadata.TagList title="Gatekeeper">
              <Detail.Metadata.TagList.Item {...statusTag(sec?.gatekeeperStatus, GATEKEEPER_LABELS)} />
            </Detail.Metadata.TagList>
            <Detail.Metadata.TagList title="SIP">
              <Detail.Metadata.TagList.Item {...statusTag(sec?.sipStatus)} />
            </Detail.Metadata.TagList>
            <Detail.Metadata.TagList title="Activation Lock">
              <Detail.Metadata.TagList.Item
                text={sec?.activationLockEnabled == null ? "—" : sec.activationLockEnabled ? "Enabled" : "Disabled"}
                color={sec?.activationLockEnabled == null ? Color.SecondaryText : boolColor(!sec.activationLockEnabled)}
              />
            </Detail.Metadata.TagList>
            {sec?.firewallEnabled != null ? (
              <Detail.Metadata.TagList title="Firewall">
                <Detail.Metadata.TagList.Item
                  text={yesNo(sec.firewallEnabled)}
                  color={boolColor(sec.firewallEnabled, true)}
                />
              </Detail.Metadata.TagList>
            ) : null}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {error ? <ErrorActions onRetry={revalidate} /> : null}
          <CommonActions computer={ref} />
          {/* After the shared actions, so a failed side panel never takes over ↵. */}
          {!error && queueError ? (
            <Action
              title="Retry Command Queue"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={retryQueue}
            />
          ) : null}
          <ActionPanel.Section title="Browse">
            {groupCount > 0 ? (
              <Action.Push
                title={`Group Memberships (${groupCount})`}
                icon={Icon.TwoPeople}
                shortcut={{ modifiers: ["cmd", "shift"], key: "g" }}
                target={<GroupsList computerName={name} groups={computer?.groupMemberships ?? []} />}
              />
            ) : null}
            {profileCount > 0 ? (
              <Action.Push
                title={`Configuration Profiles (${profileCount})`}
                icon={Icon.Document}
                shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
                target={<ProfilesList computerName={name} profiles={computer?.configurationProfiles ?? []} />}
              />
            ) : null}
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

/**
 * Triage-first main pane: health headline → MDM command queue (pending/failed)
 * → Extension Attributes. Scalar facts and the group/profile counts live in the
 * metadata sidebar; groups/profiles are browsed from the ⌘K Actions menu.
 */
function buildMarkdown(
  name: string,
  c: ComputerInventory | undefined,
  loc: ComputerInventory["userAndLocation"],
  queue: Awaited<ReturnType<typeof getCommandQueue>> | undefined,
  queueError: Error | undefined,
): string {
  if (!c) return `# ${escapeInline(name)}\n\nLoading inventory…`;

  const userName = loc?.realname ?? loc?.realName;
  const userLine = userName
    ? `**${escapeInline(userName)}**${loc?.username ? ` · ${codeSpan(loc.username)}` : ""}`
    : loc?.username
      ? codeSpan(loc.username)
      : "_Unassigned_";

  const flags = computerHealthFlags(c);
  const parts: string[] = [`# ${escapeInline(name)}`, userLine];
  // Only surface a headline when something needs attention; healthy = no banner.
  if (flags.length) parts.push(`> **Needs attention:** ${flags.join(" · ")}`);

  // MDM command queue first — pending/failed are the key triage signal. A
  // failed load is said out loud, so an empty queue never reads as "all clear".
  if (queueError) {
    parts.push("## MDM Command Queue");
    parts.push(`_Couldn't load the command queue: ${escapeInline(queueError.message)}_`);
  } else if (queue) {
    const { pending, failed, completed } = queue;
    parts.push("## MDM Command Queue");
    if (pending.length === 0 && failed.length === 0) {
      parts.push(
        completed.length
          ? `No pending or failed commands. _(${completed.length} completed recently.)_`
          : "No pending or failed commands.",
      );
    } else {
      parts.push(`**Pending:** ${pending.length}  ·  **Failed:** ${failed.length}`);
      const list = (label: string, items: typeof pending) =>
        items.length
          ? `**${label}**\n` +
            items
              .slice(0, 15)
              .map(
                (cmd) =>
                  `- ${escapeInline(cmd.name ?? cmd.status ?? "Command")}${cmd.issued ? ` · ${escapeInline(cmd.issued)}` : ""}`,
              )
              .join("\n")
          : "";
      parts.push(list("Pending", pending));
      parts.push(list("Failed", failed));
    }
  }

  // Extension Attributes — org-defined, high-signal, tabular.
  const eas = (c.extensionAttributes ?? c.general?.extensionAttributes ?? []).filter((ea) => ea.name);
  if (eas.length) {
    parts.push("## Extension Attributes");
    parts.push(extensionAttributesMarkdown(eas.map((ea) => ({ name: ea.name, values: ea.values ?? [] }))));
  }

  return parts.filter(Boolean).join("\n\n");
}
