import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getDataplane, peerForDevice } from "./api/surge";
import { getDeviceByNodeId, getDevicePosture, listDeviceInvites, listDevices, listRoutesForDevice } from "./api/tscli";
import { ErrorList } from "./components/ErrorList";
import { deviceLabel, deviceStateLabel, relTime, statusIcon } from "./lib/format";
import { ApiRecord, dataplaneBadge, Device, DeviceRoute } from "./types";

/**
 * N1 — Device detail (read). A dedicated entry that lazily fetches the richer
 * single-device `--all` record plus posture attributes and subnet routes,
 * complementing the inline detail in All Devices.
 */
export default function DeviceDetail() {
  const { data, isLoading, error, revalidate } = usePromise(() => listDevices(), []);
  const { data: dp } = usePromise(async () => getDataplane(), []);
  if (error) return <ErrorList error={error} onRetry={() => void revalidate()} originalTitle="Device Detail" />;

  const devices = data ?? [];
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Choose a device…">
      <List.Section title={`Devices · ${devices.length}`}>
        {devices.map((d) => {
          const badge = dp ? dataplaneBadge(peerForDevice(dp, d.id, d.name, d.ips)) : undefined;
          return (
            <List.Item
              key={d.id}
              title={deviceLabel(d)}
              subtitle={`${deviceStateLabel(d)} · ${d.os ?? "?"}`}
              accessories={badge ? [{ text: badge }] : undefined}
              icon={statusIcon(d.online)}
              keywords={[d.name, d.hostname, ...d.ips]}
              actions={
                <ActionPanel>
                  <Action.Push title="Full Detail" icon={Icon.Eye} target={<RichDevice nodeId={d.id} fallback={d} />} />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}

function RichDevice({ nodeId, fallback }: { nodeId: string; fallback: Device }) {
  const { data, isLoading, error } = usePromise(async () => {
    const [full, posture, routes, dp, invites] = await Promise.all([
      getDeviceByNodeId(nodeId),
      getDevicePosture(nodeId).catch(() => undefined),
      listRoutesForDevice(nodeId).catch(() => [] as DeviceRoute[]),
      getDataplane(),
      listDeviceInvites(nodeId).catch(() => [] as ApiRecord[]),
    ]);
    const base = full ?? fallback;
    const peer = peerForDevice(dp, base.id, base.name, base.ips);
    return { full: base, posture, routes, dp, peer, invites };
  }, []);

  if (error) return <Detail markdown={`## Detail error\n\n\`${String(error)}\``} />;
  if (isLoading || !data) return <Detail markdown={`## ${deviceLabel(fallback)}\n\nLoading…`} />;

  const d = data.full;
  const cc = d.clientConnectivity;
  const postureRows = data.posture
    ? Object.entries(data.posture.attributes).map(([k, v]) => `  - \`${k}\` = ${JSON.stringify(v)}`)
    : ["  (no posture attributes)"];

  const md = [
    `# ${deviceLabel(d)}`,
    "",
    "## Identity",
    `- FQDN: \`${d.name}\``,
    `- Hostname: ${d.hostname}`,
    `- NodeID: \`${d.id}\``,
    `- OS: ${d.os ?? "—"} · Client: ${d.os ?? "—"}`,
    `- Owner: ${d.user ?? "—"}`,
    "",
    "## Status (API)",
    `- ${deviceStateLabel(d)}`,
    `- LastSeen: ${d.lastSeen ?? "—"}${d.lastSeen ? ` (${relTime(d.lastSeen)})` : ""}`,
    `- Key expiry disabled: ${d.keyExpiryDisabled == null ? "?" : d.keyExpiryDisabled ? "yes" : "no"} · Expires: ${d.keyExpiry ?? "—"}`,
    `- Connected-to-control: ${d.connectedToControl ?? d.online}`,
    cc ? `- clientConnectivity: \`${JSON.stringify(cc)}\`` : "",
    "",
    "## Addresses",
    `- Tailscale IPs: ${d.ips.join(", ") || "—"}`,
    `- Subnet routes: ${data.routes.length ? data.routes.map((r) => `${r.prefix}${r.enabled ? "✓" : "…"}`).join(", ") : "none"}`,
    "",
    "## Posture attributes",
    postureRows.join("\n"),
    "",
    "## Device invites",
    ...(data.invites.length
      ? data.invites.flatMap((iv, i) => [
          `  - invite ${i + 1}:`,
          ...Object.entries(iv).map(([k, v]) => `    - ${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`),
        ])
      : ["  (none)"]),
    data.dp
      ? [
          "",
          `## Local data-plane (this machine ↔ ${deviceLabel(d)}) · via Surge`,
          data.peer && data.peer.online
            ? [
                `- Path: **${data.peer.connectionType === "direct" ? "P2P (direct)" : data.peer.connectionType === "relay" ? "DERP relay" : "unknown"}**${data.peer.latencyMs ? ` · ${data.peer.latencyMs}ms` : ""}`,
                `- Direct address: ${data.peer.directAddress ? `\`${data.peer.directAddress}\`` : "none established"}`,
                `- DERP: ${data.peer.derpRegionCode ?? data.peer.derpRegionID ?? "—"} · handshake: ${data.peer.handshakeCompleted ? "completed" : "incomplete"}`,
                `- Home DERP: ${data.dp.homeDerpRegionCode ?? data.dp.homeDerpRegionID ?? "—"}${data.dp.derpOnly ? " · **DERP-only**" : ""}`,
              ].join("\n")
            : `- no live session (peer offline — Surge fields would be last-session residuals) · module: ${data.dp.state}`,
        ].join("\n")
      : "",
    "",
    "_Data via tscli / Tailscale API — online state has minute-level lag._",
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <Detail
      markdown={md}
      actions={
        <ActionPanel>
          {d.ipv4 && <Action.CopyToClipboard title="Copy IPv4" content={d.ipv4} icon={Icon.Network} />}
          <Action.CopyToClipboard title="Copy FQDN" content={d.name} icon={Icon.Globe} />
          <Action.OpenInBrowser
            title="Open in Admin Console"
            url={`https://login.tailscale.com/admin/machines/${d.id}`}
            icon={Icon.Globe}
          />
        </ActionPanel>
      }
    />
  );
}
