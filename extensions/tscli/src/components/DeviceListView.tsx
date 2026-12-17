import {
  Action,
  ActionPanel,
  Clipboard,
  Detail,
  Icon,
  Image,
  Toast,
  confirmAlert,
  launchCommand,
  LaunchType,
  List,
  showHUD,
  showToast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { dataplaneEnabled, loadDataplane, peerForDevice } from "../api/surge";
import { dataplaneBadge, Device, SurgeDataplane } from "../types";
import { deviceLabel, deviceStateLabel, deviceSubtitle, magicDnsName, primaryIp, statusIcon } from "../lib/format";
import {
  disableAllDeviceRoutes,
  expireDeviceKeyNow,
  getDnsConfiguration,
  prefs,
  resolveActiveTailnet,
  setDeviceAuthorized,
  setDeviceKeyExpiryDisabled,
  setStoredSelfDevice,
  writeProtectionStatus,
} from "../api/tscli";
import { DeviceTextForm, RoutesEnableForm, failureText } from "./DeviceForms";

function adminURL(): string {
  return prefs().adminConsoleURL?.trim() || "https://login.tailscale.com/admin/machines";
}

function copyName(d: Device): string {
  return deviceLabel(d);
}

/** Shared device list used by devices / my-devices / exit-nodes (COMPARISON #1/#2/#5).
 * FR-B9: when the Surge data-plane opt-in is active, each row also gets a
 * "this machine ↔ device" path badge (P2P / relay), local (Surge) sourced.
 * FR-B6 (N2/N3): per-device write actions — every call goes through the
 * adapter's assertWritable gate; destructive ones additionally require a
 * native confirmAlert. `reload` re-runs the parent's fetch after success. */
export function DeviceListView(props: {
  title: string;
  devices: Device[];
  loading?: boolean;
  emptyMessage?: string;
  showOwner?: boolean;
  reload?: () => void;
}) {
  const { title, devices, loading, emptyMessage, showOwner, reload } = props;

  const on = dataplaneEnabled();
  // args=[on]: usePromise re-runs when the opt-in flag changes (0-arg fn can't take deps)
  const { data: dp } = usePromise(async (enabled: boolean) => (enabled ? loadDataplane().catch(() => null) : null), [on]);
  const { data: wp } = usePromise(() => writeProtectionStatus(), []);

  return (
    <List isLoading={loading} searchBarPlaceholder="Filter devices…">
      {wp?.on && (
        <List.Section title="Write Protection">
          <List.Item
            title="Write Protection is ON — device write actions are blocked"
            subtitle="Read-only mode (FR-C5). Open the toggle command to allow writes, then come back."
            icon={Icon.Lock}
            actions={
              <ActionPanel>
                <Action
                  title="Open Write Protection"
                  icon={Icon.LockUnlocked}
                  onAction={() => launchCommand({ name: "write-protection", type: LaunchType.UserInitiated })}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title={`${title} · ${devices.length}`}>
        {devices.map((d) => (
          <DeviceRow key={d.id} d={d} showOwner={showOwner} dp={dp ?? undefined} reload={reload} />
        ))}
        {!loading && devices.length === 0 && (
          <List.Item
            title="No devices"
            subtitle={emptyMessage ?? "Nothing matched. Try `Run Doctor` to check tscli credentials and tailnet scope."}
            actions={
              <ActionPanel>
                <Action
                  title="Run Doctor"
                  icon={Icon.Wrench}
                  onAction={() => launchCommand({ name: "doctor", type: LaunchType.UserInitiated })}
                />
              </ActionPanel>
            }
          />
        )}
      </List.Section>
      <List.Section title="Bulk">
        <List.Item
          title="Cleanup disconnected devices…"
          subtitle="tscli dry-run preview → typed DELETE confirmation → --confirm"
          icon={Icon.Trash}
          actions={
            <ActionPanel>
              <Action
                title="Open Cleanup Command"
                icon={Icon.Trash}
                onAction={() => launchCommand({ name: "device-cleanup", type: LaunchType.UserInitiated })}
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}

/** confirmAlert → run write → toast outcome → reload. Blocked writes surface the
 * write-blocked hint straight from TscliError. */
function writeFlow(o: {
  title: string;
  message: string;
  icon?: Image.ImageLike;
  run: () => Promise<unknown>;
  okTitle: string;
  okMessage?: string;
  reload?: () => void;
}) {
  return async () => {
    const go = await confirmAlert({ title: o.title, message: o.message, icon: o.icon ?? Icon.Warning });
    if (!go) return;
    try {
      await o.run();
      await showToast({ style: Toast.Style.Success, title: o.okTitle, message: o.okMessage });
      o.reload?.();
    } catch (e) {
      await showToast({ style: Toast.Style.Failure, title: "Write failed", message: failureText(e) });
    }
  };
}

function DeviceRow({ d, showOwner, dp, reload }: { d: Device; showOwner?: boolean; dp?: SurgeDataplane; reload?: () => void }) {
  const peer = peerForDevice(dp ?? null, d.id, d.name, d.ips);
  const badge = dataplaneBadge(peer);
  const subtitle = `${deviceSubtitle(d)}${showOwner && d.user ? ` · ${d.user}` : ""}`;
  const ip = primaryIp(d);
  const name = copyName(d);

  const markdown = () => {
    const rows = [
      `- Hostname: **${d.hostname}**`,
      `- Name: ${d.name}`,
      `- State: ${deviceStateLabel(d)} (API view)`,
      `- Authorized: ${d.authorized === undefined ? "—" : d.authorized ? "yes" : "no"}`,
      `- Addresses: ${d.ips.join(", ") || "—"}`,
      `- OS: ${d.os ?? "—"}`,
      `- Owner: ${d.user ?? "—"}`,
      `- LastSeen: ${d.lastSeen ?? "—"}`,
      `- Tags: ${d.tags.join(", ") || "—"}`,
      `- Advertises exit node: ${d.advertisesExitNode ? "yes" : "no"}`,
      `- Advertised routes: ${d.advertisedRoutes?.join(", ") || "—"}`,
      `- Enabled routes: ${d.enabledRoutes?.join(", ") || "—"}`,
      `- Key expiry: ${d.keyExpiry ?? "—"}${d.keyExpiryDisabled ? " (disabled)" : ""}`,
    ];
    const local =
      peer && peer.online
        ? [
            `## Local data-plane (this machine ↔ ${name}) · via Surge`,
            `- Path: **${peer.connectionType === "direct" ? "P2P (direct)" : peer.connectionType === "relay" ? "DERP relay" : "unknown"}**${peer.latencyMs ? ` · ${peer.latencyMs}ms` : ""}${peer.connectionType === "relay" && peer.directAddress ? " · P2P ready (upgrades automatically on traffic)" : ""}`,
            peer.directAddress ? `- Direct address: \`${peer.directAddress}\`` : "- Direct address: none established",
            peer.derpRegionCode || peer.derpRegionID ? `- DERP: ${peer.derpRegionCode ?? peer.derpRegionID}` : "- DERP: —",
            `- Handshake: ${peer.handshakeCompleted ? "completed" : "incomplete"} · candidate endpoints: ${peer.candidateEndpoints ?? "—"}`,
          ].join("\n")
        : undefined;
    return (
      `# ${name}\n\n${rows.join("\n")}\n\n*Data via tscli / Tailscale API — online state has minute-level lag.*\n` +
      (local ? `\n${local}\n` : "")
    );
  };

  return (
    <List.Item
      title={name}
      subtitle={subtitle}
      accessories={badge ? [{ text: badge }, ...(ip ? [{ text: ip }] : [])] : ip ? [{ text: ip }] : undefined}
      icon={statusIcon(d.online)}
      keywords={[d.os ?? "", d.user ?? "", d.name, ...d.tags, ...d.ips].filter(Boolean)}
      actions={
        <ActionPanel>
          <Action.Push title="Device Detail" icon={Icon.Eye} target={<Detail markdown={markdown()} />} />
          {d.ipv4 && <Action.CopyToClipboard title="Copy IPv4" content={d.ipv4} icon={Icon.Network} />}
          {d.ipv6 && <Action.CopyToClipboard title="Copy IPv6" content={d.ipv6} icon={Icon.Network} />}
          <Action
            title="Copy MagicDNS"
            icon={Icon.Globe}
            onAction={async () => {
              const cfg = await getDnsConfiguration();
              const tailnet = await resolveActiveTailnet();
              const magic = magicDnsName(d, cfg.magicDNSRoot, tailnet);
              if (!magic) return;
              await Clipboard.copy(magic);
            }}
          />
          <Action
            title="Set as This Machine"
            icon={Icon.Person}
            onAction={async () => {
              await setStoredSelfDevice(d.id);
              await showHUD(`${name} bound as this machine`);
            }}
          />
          <Action.OpenInBrowser url={adminURL()} title="Open in Admin Console" icon={Icon.Globe} />
          <ActionPanel.Section title="Manage (FR-B6 · write)">
            <Action.Push title="Rename…" icon={Icon.Pencil} target={<DeviceTextForm d={d} kind="name" reload={reload} />} />
            <Action.Push title="Replace Tags…" icon={Icon.Tag} target={<DeviceTextForm d={d} kind="tags" reload={reload} />} />
            <Action.Push title="Change IPv4…" icon={Icon.Network} target={<DeviceTextForm d={d} kind="ip" reload={reload} />} />
            <Action.Push title="Enable Advertised Routes…" icon={Icon.ArrowUp} target={<RoutesEnableForm d={d} reload={reload} />} />
            <Action
              title={d.authorized === false ? "Approve Device" : "Unapprove Device (Cuts Access)"}
              icon={d.authorized === false ? Icon.Checkmark : Icon.Xmark}
              onAction={writeFlow({
                title: d.authorized === false ? "Approve device" : "Unapprove device",
                message:
                  d.authorized === false
                    ? `Grant tailnet access to ${name}?`
                    : `Revoke tailnet access for ${name}? Its connections drop immediately and it must be re-approved to rejoin.`,
                icon: d.authorized === false ? Icon.Checkmark : Icon.Xmark,
                run: () => setDeviceAuthorized(d.id, d.authorized === false),
                okTitle: d.authorized === false ? "Device approved" : "Device unapproved",
                reload,
              })}
            />
            <Action
              title={d.keyExpiryDisabled ? "Re-Enable Key Expiry" : "Disable Key Expiry"}
              icon={Icon.Clock}
              onAction={writeFlow({
                title: d.keyExpiryDisabled ? "Re-enable key expiry" : "Disable key expiry",
                message: d.keyExpiryDisabled
                  ? `Resume scheduled key expiry for ${name}? The key will expire on its normal cycle.`
                  : `Never-expire the key of ${name}? A non-expiring key weakens rotation guarantees — prefer ephemeral keys for automation instead.`,
                run: () => setDeviceKeyExpiryDisabled(d.id, !d.keyExpiryDisabled),
                okTitle: d.keyExpiryDisabled ? "Key expiry re-enabled" : "Key expiry disabled",
                reload,
              })}
            />
            <Action
              title="Expire Device Key NOW…"
              icon={Icon.Trash}
              onAction={writeFlow({
                title: "Expire device key now",
                message: `Immediately expire ${name}'s key? The device drops off the tailnet and a user must re-authenticate (re-add) to return. This is not reversible from the API.`,
                icon: Icon.Trash,
                run: () => expireDeviceKeyNow(d.id),
                okTitle: "Device key expired",
                okMessage: `${name} must re-authenticate to rejoin`,
                reload,
              })}
            />
            <Action
              title="Disable ALL Enabled Routes…"
              icon={Icon.ArrowDown}
              onAction={writeFlow({
                title: "Disable all enabled routes",
                message: `Revoke every enabled subnet route on ${name}? tscli 0.12 has no per-route revoke — this is all-or-nothing. Routes can be re-approved afterwards from the device.`,
                icon: Icon.ArrowDown,
                run: () => disableAllDeviceRoutes(d.id),
                okTitle: "All routes disabled",
                reload,
              })}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
