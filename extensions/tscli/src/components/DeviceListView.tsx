import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Detail,
  Icon,
  Image,
  Toast,
  confirmAlert,
  List,
  showHUD,
  showToast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { dataplaneEnabled, loadDataplane, peerForDevice } from "../api/surge";
import { dataplaneBadge, Device, SurgeDataplane } from "../types";
import {
  deviceLabel,
  deviceStateLabel,
  deviceSubtitle,
  magicDnsName,
  primaryIp,
  selfStatusIcon,
  statusIcon,
} from "../lib/format";
import {
  disableAllDeviceRoutes,
  expireDeviceKeyNow,
  getDnsConfiguration,
  prefs,
  resolveActiveTailnet,
  resolveSelfDevice,
  setDeviceAuthorized,
  setDeviceKeyExpiryDisabled,
  setStoredSelfDevice,
  writeProtectionStatus,
} from "../api/tscli";
import { DeviceTextForm, EditMachineNameForm, RoutesEnableForm, failureText } from "./DeviceForms";
import { errorDiagnosisActions, launchRecoveryCommand } from "./ErrorList";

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
 * adapter's assertWritable gate; all require a native confirmAlert, and the
 * irreversible one (expire key now) additionally uses destructive styling on both
 * the action and its confirm button (FR-C3). `reload` re-runs the parent's fetch
 * after success; a failure parks a "Write failed" row with the standard error
 * actions (see ErrorList). */
export function DeviceListView(props: {
  title: string;
  devices: Device[];
  loading?: boolean;
  emptyMessage?: string;
  showOwner?: boolean;
  reload?: () => void;
}) {
  const { title, devices, loading, emptyMessage, showOwner, reload } = props;

  // Last failed device write: kept as view state so the standard diagnostics
  // (Try Again / Run Doctor / Copy Error / Report Issue) stay reachable after the
  // failure toast has disappeared (a toast alone is transient).
  const [writeFailure, setWriteFailure] = useState<WriteFailure | null>(null);

  const on = dataplaneEnabled();
  // args=[on]: usePromise re-runs when the opt-in flag changes (0-arg fn can't take deps)
  const { data: dp } = usePromise(
    async (enabled: boolean) => (enabled ? loadDataplane().catch(() => null) : null),
    [on],
  );
  const { data: wp } = usePromise(() => writeProtectionStatus(), []);
  // Self-device marker (COMPARISON N21): the resolved "this machine" row is
  // labeled in list, pushed detail and the row actions. Same source of truth as
  // Status/Menu Bar (binding > preference > IP/name heuristics); unresolved → no marker.
  const { data: self, revalidate: revalidateSelf } = usePromise(() => resolveSelfDevice(), []);

  return (
    <List isLoading={loading} searchBarPlaceholder="Filter devices…">
      {writeFailure && (
        <List.Section title="Write failed">
          <List.Item
            title={`${writeFailure.action} — failed`}
            subtitle={failureText(writeFailure.error)}
            icon={Icon.XmarkCircle}
            actions={
              <ActionPanel>
                {[
                  ...errorDiagnosisActions(writeFailure.error, async () => {
                    const retry = writeFailure.retry;
                    setWriteFailure(null);
                    await retry();
                  }),
                  <Action key="dismiss" title="Dismiss" icon={Icon.Xmark} onAction={() => setWriteFailure(null)} />,
                ]}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {wp?.on && (
        <List.Section title="Write Protection">
          <List.Item
            title="Write Protection is ON — device write actions are blocked"
            subtitle="Read-only mode. Open the Write Protection command to allow writes, then come back."
            icon={Icon.Lock}
            actions={
              <ActionPanel>
                <Action
                  title="Open Write Protection"
                  icon={Icon.LockUnlocked}
                  onAction={() => launchRecoveryCommand("write-protection", "Could not open Write Protection")}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title={`${title} · ${devices.length}`}>
        {devices.map((d) => (
          <DeviceRow
            key={d.id}
            d={d}
            showOwner={showOwner}
            dp={dp ?? undefined}
            reload={reload}
            onWriteFailure={setWriteFailure}
            selfId={self?.device?.id}
            selfSource={self?.source}
            revalidateSelf={revalidateSelf}
          />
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
                  onAction={() => launchRecoveryCommand("doctor", "Could not run Doctor")}
                />
              </ActionPanel>
            }
          />
        )}
      </List.Section>
      <List.Section title="Bulk">
        <List.Item
          title="Cleanup disconnected devices…"
          subtitle="Dry-run preview first, then type DELETE to confirm"
          icon={Icon.Trash}
          actions={
            <ActionPanel>
              <Action
                title="Open Cleanup Command"
                icon={Icon.Trash}
                onAction={() => launchRecoveryCommand("device-cleanup", "Could not open Device Cleanup")}
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}

/** A failed device write, recorded by the caller (`DeviceListView`) so the list can
 * keep a reachable failure row with `retry` for the Try Again action. */
export interface WriteFailure {
  action: string;
  error: unknown;
  retry: () => Promise<void>;
}

/** confirmAlert → run write → toast outcome → reload. Blocked writes surface the
 * write-blocked hint straight from TscliError.
 * - `destructive: true` (FR-C3) makes the confirmation button destructive
 *   (`Alert.ActionStyle.Destructive`); pair it with `style={Action.Style.Destructive}`
 *   on the action itself. Off by default so reversible writes (routes, key expiry
 *   toggles, approval) keep the plain confirmation.
 * - `onFailure` records the error + a retry closure in addition to the transient
 *   toast, so the standard error actions survive it. */
export function writeFlow(o: {
  title: string;
  message: string;
  icon?: Image.ImageLike;
  destructive?: boolean;
  confirmLabel?: string;
  run: () => Promise<unknown>;
  okTitle: string;
  okMessage?: string;
  reload?: () => void;
  onFailure?: (f: WriteFailure) => void;
}) {
  return async () => {
    async function flow(): Promise<void> {
      const go = await confirmAlert(
        o.destructive
          ? {
              title: o.title,
              message: o.message,
              icon: o.icon ?? Icon.Warning,
              primaryAction: { title: o.confirmLabel ?? "Confirm", style: Alert.ActionStyle.Destructive },
            }
          : { title: o.title, message: o.message, icon: o.icon ?? Icon.Warning },
      );
      if (!go) return;
      try {
        await o.run();
        await showToast({ style: Toast.Style.Success, title: o.okTitle, message: o.okMessage });
        o.reload?.();
      } catch (e) {
        await showToast({ style: Toast.Style.Failure, title: "Write failed", message: failureText(e) });
        o.onFailure?.({ action: o.title, error: e, retry: flow });
      }
    }
    await flow();
  };
}

function DeviceRow({
  d,
  showOwner,
  dp,
  reload,
  onWriteFailure,
  selfId,
  selfSource,
  revalidateSelf,
}: {
  d: Device;
  showOwner?: boolean;
  dp?: SurgeDataplane;
  reload?: () => void;
  onWriteFailure?: (f: WriteFailure) => void;
  selfId?: string;
  selfSource?: string;
  revalidateSelf?: () => void;
}) {
  const peer = peerForDevice(dp ?? null, d.id, d.name, d.ips);
  const badge = dataplaneBadge(peer);
  const isSelf = !!selfId && d.id === selfId;
  const subtitle = `${isSelf ? "This machine · " : ""}${deviceSubtitle(d)}${showOwner && d.user ? ` · ${d.user}` : ""}`;
  const ip = primaryIp(d);
  const name = copyName(d);
  const sshUser = prefs().sshUser?.trim();
  const sshTarget = d.ipv4 ? (sshUser ? `${sshUser}@${d.ipv4}` : d.ipv4) : undefined;

  const markdown = () => {
    const rows = [
      isSelf ? "- **This machine** (as resolved by this extension)" : "",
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
            peer.derpRegionCode || peer.derpRegionID
              ? `- DERP: ${peer.derpRegionCode ?? peer.derpRegionID}`
              : "- DERP: —",
            `- Handshake: ${peer.handshakeCompleted ? "completed" : "incomplete"} · candidate endpoints: ${peer.candidateEndpoints ?? "—"}`,
          ].join("\n")
        : undefined;
    return (
      `# ${name}${isSelf ? " · this machine" : ""}\n\n${rows.filter(Boolean).join("\n")}\n\n*Data via tscli / Tailscale API — online state has minute-level lag.*\n` +
      (local ? `\n${local}\n` : "")
    );
  };

  return (
    <List.Item
      title={name}
      subtitle={subtitle}
      accessories={badge ? [{ text: badge }, ...(ip ? [{ text: ip }] : [])] : ip ? [{ text: ip }] : undefined}
      icon={isSelf ? selfStatusIcon(d.online) : statusIcon(d.online)}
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
          {sshTarget && <Action.CopyToClipboard title="Copy SSH" content={`ssh ${sshTarget}`} icon={Icon.Terminal} />}
          {sshTarget && <Action.CopyToClipboard title="Copy Mosh" content={`mosh ${sshTarget}`} icon={Icon.Terminal} />}
          {isSelf && selfSource === "binding" ? (
            <Action
              title="Unbind This Machine"
              icon={Icon.Xmark}
              onAction={async () => {
                await setStoredSelfDevice(null);
                revalidateSelf?.();
                await showHUD("Unbound — falls back to name/IP auto-detection");
              }}
            />
          ) : (
            <Action
              title="Set as This Machine"
              icon={Icon.Person}
              onAction={async () => {
                await setStoredSelfDevice(d.id);
                revalidateSelf?.();
                await showHUD(`${name} bound as this machine`);
              }}
            />
          )}
          <Action.OpenInBrowser url={adminURL()} title="Open in Admin Console" icon={Icon.Globe} />
          <ActionPanel.Section title="Manage (writes)">
            <Action.Push
              title="Edit Machine Name…"
              icon={Icon.Pencil}
              target={<EditMachineNameForm d={d} reload={reload} />}
            />
            <Action.Push
              title="Replace Tags…"
              icon={Icon.Tag}
              target={<DeviceTextForm d={d} kind="tags" reload={reload} />}
            />
            <Action.Push
              title="Change IPv4…"
              icon={Icon.Network}
              target={<DeviceTextForm d={d} kind="ip" reload={reload} />}
            />
            <Action.Push
              title="Enable Advertised Routes…"
              icon={Icon.ArrowUp}
              target={<RoutesEnableForm d={d} reload={reload} />}
            />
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
                onFailure: onWriteFailure,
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
                onFailure: onWriteFailure,
              })}
            />
            <Action
              title="Expire Device Key Now…"
              icon={Icon.Trash}
              // Irreversible from the API (device must re-authenticate) → destructive
              // action styling + destructive confirmation button (FR-C3).
              style={Action.Style.Destructive}
              onAction={writeFlow({
                title: "Expire device key now",
                message: `Immediately expire ${name}'s key? The device drops off the tailnet and a user must re-authenticate (re-add) to return. This is not reversible from the API.`,
                icon: Icon.Trash,
                destructive: true,
                confirmLabel: "Expire Key Now",
                run: () => expireDeviceKeyNow(d.id),
                okTitle: "Device key expired",
                okMessage: `${name} must re-authenticate to rejoin`,
                reload,
                onFailure: onWriteFailure,
              })}
            />
            <Action
              title="Disable All Enabled Routes…"
              icon={Icon.ArrowDown}
              onAction={writeFlow({
                title: "Disable all enabled routes",
                message: `Revoke every enabled subnet route on ${name}? tscli 0.12 has no per-route revoke — this is all-or-nothing. Routes can be re-approved afterwards from the device.`,
                icon: Icon.ArrowDown,
                run: () => disableAllDeviceRoutes(d.id),
                okTitle: "All routes disabled",
                reload,
                onFailure: onWriteFailure,
              })}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
