import { Action, ActionPanel, Clipboard, Icon, LocalStorage, Widget, showHUD } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { launchRecoveryCommand } from "../components/ErrorList";
import { dataplaneEnabled, getDataplane, peerForDevice } from "../api/surge";
import { backgroundTtlMs, listDevices, resolveSelfDevice, widgetContextKey } from "../api/tscli";
import { deviceLabel, primaryIp, sortDevices, statusIcon } from "../lib/format";
import { dataplaneBadge } from "../types";

interface Row {
  label: string;
  ip?: string;
  online: boolean;
  full: string;
  /** FR-B9: local (Surge) path badge, only when opt-in is on and peer is live */
  badge?: string;
  /** N21: row is the resolved "this machine" device */
  self?: boolean;
}
interface DevicesSnapshot {
  /** epoch ms of the underlying fetch — cadence gate across widget runs (see `load`) */
  at: number;
  /** tailnet/self-binding/Surge/cadence fingerprint; a mismatch invalidates the snapshot */
  ctx: string;
  errored: boolean;
  items: Row[];
}

const SNAPSHOT_KEY = "widget-devices-snapshot";

async function fetchRows(): Promise<{ errored: boolean; items: Row[] }> {
  try {
    const [devices, dp, self] = await Promise.all([
      listDevices({ ttlMs: backgroundTtlMs() }),
      dataplaneEnabled() ? getDataplane() : Promise.resolve(null),
      resolveSelfDevice({ ttlMs: backgroundTtlMs() }),
    ]);
    const selfId = self.device?.id;
    const sorted = sortDevices(devices);
    return {
      errored: false,
      items: sorted.slice(0, 12).map((d) => ({
        label: deviceLabel(d),
        ip: primaryIp(d),
        online: d.online,
        full: d.ips.join(", "),
        badge: dp ? dataplaneBadge(peerForDevice(dp, d.id, d.name, d.ips)) : undefined,
        self: !!selfId && d.id === selfId,
      })),
    };
  } catch {
    return { errored: true, items: [] };
  }
}

function parseSnapshot(raw?: string): DevicesSnapshot | undefined {
  if (!raw) return undefined;
  try {
    const v = JSON.parse(raw) as DevicesSnapshot;
    return typeof v?.at === "number" && typeof v?.ctx === "string" && Array.isArray(v?.items) ? v : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Cadence gate (NFR-1 / refreshInterval): each widget refresh runs in a fresh
 * process, so the adapter's in-memory TTL cache cannot survive platform ticks.
 * The last successful snapshot is persisted to LocalStorage (JSON string, per
 * the `menuSnapshot` convention — `LocalStorage.Value` is primitives only); a
 * wake-up inside the TTL window is served from storage without spawning tscli.
 * The snapshot also carries a context fingerprint (tailnet, self binding, Surge
 * opt-in, cadence): switching any of them invalidates it immediately, so a long
 * TTL can never show or copy IPs from the wrong network.
 * A failed fetch is never persisted, so the next tick retries on its own.
 */
async function load(): Promise<DevicesSnapshot> {
  const ctx = await widgetContextKey();
  const cached = parseSnapshot(await LocalStorage.getItem<string>(SNAPSHOT_KEY));
  if (cached && cached.ctx === ctx && Date.now() - cached.at < backgroundTtlMs()) return cached;
  const fresh: DevicesSnapshot = { at: Date.now(), ctx, ...(await fetchRows()) };
  if (!fresh.errored) await LocalStorage.setItem(SNAPSHOT_KEY, JSON.stringify(fresh));
  return fresh;
}

/**
 * W2 — Tailscale Devices widget (✅, COMPARISON §2): tailnet devices online-first
 * with IPs, up to the widget item cap. Copy IP as the per-item action.
 * FR-B9: with the opt-in on, live peers also show their local path badge
 * (P2P · Nms / relay · DERP xx) — "this machine ↔ device" semantics only.
 * Recovery (widget rule): the empty state is always present (shown whenever
 * the card has no items — error, empty, or first load), and card-level
 * "Retry Now" / "Open Doctor" actions provide a way out of failures.
 * NOTE: must be a sync client component (async widgets trigger the
 * "async Client Component" warning in `ray develop`); useCachedPromise
 * persists the last snapshot across runs.
 */
export default function DevicesWidget() {
  const { data, isLoading, revalidate } = useCachedPromise(load, []);
  const { errored, items } = data ?? { errored: false, items: [] as Row[] };

  const emptyState = errored
    ? { title: "Tailscale", subtitle: "Could not load devices (tscli/API) — Retry or open Doctor" }
    : data
      ? { title: "Tailscale devices", subtitle: "No devices visible to this credential" }
      : { title: "Tailscale devices", subtitle: "loading…" };

  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={
        <ActionPanel>
          <Action
            title="Retry Now"
            icon={Icon.ArrowClockwise}
            onAction={async () => {
              await LocalStorage.removeItem(SNAPSHOT_KEY);
              revalidate();
            }}
          />
          <Action
            title="Open Doctor"
            icon={Icon.Wrench}
            onAction={() => launchRecoveryCommand("doctor", "Could not run Doctor")}
          />
        </ActionPanel>
      }
    >
      {/* Always-present child (widget empty-state rule): rendered only when the
          card has nothing else to show; items take precedence automatically. */}
      <Widget.EmptyState title={emptyState.title} subtitle={emptyState.subtitle} />
      {items.map((it) => (
        <Widget.List.Item
          key={it.label}
          id={it.label}
          title={it.label}
          subtitle={`${it.self ? "this machine · " : ""}${it.online ? (it.badge ? `online · ${it.badge}` : "online") : "offline"}`}
          accessories={it.ip ? [{ text: it.ip }] : []}
          icon={it.self ? Icon.Monitor : statusIcon(it.online)}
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
      ))}
    </Widget.List>
  );
}
