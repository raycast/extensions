import { Action, ActionPanel, Clipboard, Icon, Widget, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { dataplaneEnabled, getDataplane, peerForDevice } from "../api/surge";
import { backgroundTtlMs, listDevices } from "../api/tscli";
import { deviceLabel, primaryIp, sortDevices, statusIcon } from "../lib/format";
import { dataplaneBadge } from "../types";

interface Row {
  label: string;
  ip?: string;
  online: boolean;
  full: string;
  /** FR-B9: local (Surge) path badge, only when opt-in is on and peer is live */
  badge?: string;
}
interface DevicesData {
  errored: boolean;
  items: Row[];
}

async function load(): Promise<DevicesData> {
  try {
    const [devices, dp] = await Promise.all([
      listDevices({ ttlMs: backgroundTtlMs() }),
      dataplaneEnabled() ? getDataplane() : Promise.resolve(null),
    ]);
    const sorted = sortDevices(devices);
    return {
      errored: false,
      items: sorted.slice(0, 12).map((d) => ({
        label: deviceLabel(d),
        ip: primaryIp(d),
        online: d.online,
        full: d.ips.join(", "),
        badge: dp ? dataplaneBadge(peerForDevice(dp, d.id, d.name, d.ips)) : undefined,
      })),
    };
  } catch {
    return { errored: true, items: [] };
  }
}

/**
 * W2 — Tailscale Devices widget (✅, COMPARISON §2): tailnet devices online-first
 * with IPs, up to the widget item cap. Copy IP as the per-item action.
 * FR-B9: with the opt-in on, live peers also show their local path badge
 * (P2P · Nms / relay · DERP xx) — "this machine ↔ device" semantics only.
 * NOTE: must be a sync client component (async widgets trigger the
 * "async Client Component" warning in `ray develop`).
 */
export default function DevicesWidget() {
  const { data, isLoading } = usePromise(load, []);
  const { errored, items } = data ?? { errored: false, items: [] };

  return (
    <Widget.List isLoading={isLoading} layout="rows">
      {errored ? (
        <Widget.EmptyState title="Tailscale" subtitle="Could not load devices (tscli/API)" />
      ) : items.length === 0 ? (
        <Widget.EmptyState title="Tailscale devices" subtitle={isLoading ? "loading…" : "No devices visible to this credential"} />
      ) : (
        items.map((it) => (
          <Widget.List.Item
            key={it.label}
            id={it.label}
            title={it.label}
            subtitle={it.online ? (it.badge ? `online · ${it.badge}` : "online") : "offline"}
            accessories={it.ip ? [{ text: it.ip }] : []}
            icon={statusIcon(it.online)}
            actions={
              <ActionPanel>
                {it.full && (
                  <Action
                    title="Copy IP"
                    icon={Icon.Clipboard}
                    onAction={async () => {
                      await Clipboard.copy(it.ip ?? it.full);
                      await showHUD(`Copied ${it.ip ?? it.full}`);
                    }}
                  />
                )}
              </ActionPanel>
            }
          />
        ))
      )}
    </Widget.List>
  );
}
