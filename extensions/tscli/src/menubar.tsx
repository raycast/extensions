import {
  Clipboard,
  Color,
  Icon,
  Image,
  LaunchType,
  MenuBarExtra,
  Toast,
  getPreferenceValues,
  launchCommand,
  open,
  showHUD,
  showToast,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { dataplaneSummary, getDataplane, peerForDevice } from "./api/surge";
import {
  backgroundTtlMs,
  getStoredActiveTailnet,
  listDevices,
  loadMenuSnapshot,
  readWasStale,
  resolveSelfDevice,
  saveMenuSnapshot,
  writeProtectionStatus,
} from "./api/tscli";
import { deviceLabel, primaryIp, relTime, sortDevices } from "./lib/format";
import { GUIDE_KINDS } from "./components/ErrorList";
import { launchRecoveryCommand } from "./components/diagnosis";
import { dataplaneBadge, isMullvad } from "./types";

/** One device in a menu section — carries real online state + local path badge. */
interface MenuRow {
  label: string;
  online: boolean;
  ip?: string;
  /** FR-B9: "P2P · Nms" / "relay · P2P ready" / "relay · DERP xx" when opted in */
  path?: string;
}

interface MenuState {
  online: boolean;
  hostname?: string;
  ip?: string;
  tailnet?: string;
  selfFound: boolean;
  myDevices: MenuRow[];
  otherDevices: MenuRow[];
  exitNodes: MenuRow[];
  mullvadCount: number;
  lastSeen?: string;
  error?: string;
  errorKind?: string;
  /** FR-B9 (ADR-0007): present only when the opt-in is on and Surge responded */
  dataplane?: { summary?: string; state: string; derpOnly: boolean; home?: string; direct: number; relay: number };
  /** FR-C5: effective Write Protection state */
  wpOn?: boolean;
  /** UX: rendered from persisted snapshot while the live refresh is in flight */
  fromSnapshot?: boolean;
  snapshotAt?: number;
  /** NFR-1: the live read fell back to stale cache (offline); age is NOT renewed */
  stale?: boolean;
}

async function loadMenuState(): Promise<MenuState> {
  try {
    const ttlMs = backgroundTtlMs();
    const [devices, self, tailnet, dp, wp] = await Promise.all([
      listDevices({ ttlMs }),
      resolveSelfDevice({ ttlMs }),
      getStoredActiveTailnet(),
      getDataplane(),
      writeProtectionStatus(),
    ]);
    const stale = await readWasStale(["list", "devices", "--all"]);
    const onlinePeers = dp?.peers.filter((p) => p.online && p.handshakeCompleted) ?? [];
    const dataplane = dp
      ? {
          summary: dataplaneSummary(dp),
          state: dp.state,
          derpOnly: dp.derpOnly === true,
          home: dp.homeDerpRegionCode ?? (dp.homeDerpRegionID ? `region ${dp.homeDerpRegionID}` : undefined),
          direct: onlinePeers.filter((p) => p.connectionType === "direct").length,
          relay: onlinePeers.filter((p) => p.connectionType === "relay").length,
        }
      : undefined;
    const visible = devices.filter((d) => !isMullvad(d));
    const mullvadCount = devices.length - visible.length;
    const selfDevice = self.device;
    const mine = selfDevice?.user
      ? visible.filter((d) => d.user === selfDevice.user)
      : visible.filter((d) => d.id === selfDevice?.id);
    const others = visible.filter((d) => !mine.includes(d));
    const rows = (xs: typeof visible): MenuRow[] =>
      sortDevices(xs)
        .slice(0, 12)
        .map((d) => ({
          label: deviceLabel(d),
          online: d.online,
          ip: primaryIp(d),
          path: dp ? dataplaneBadge(peerForDevice(dp, d.id, d.name, d.ips)) : undefined,
        }));
    return {
      online: selfDevice?.online ?? false,
      selfFound: !!selfDevice,
      hostname: selfDevice ? deviceLabel(selfDevice) : undefined,
      ip: selfDevice ? primaryIp(selfDevice) : undefined,
      tailnet: tailnet ?? "tscli default",
      myDevices: rows(mine),
      otherDevices: rows(others),
      exitNodes: rows(visible.filter((d) => d.advertisesExitNode)),
      mullvadCount,
      lastSeen: selfDevice?.lastSeen,
      dataplane,
      wpOn: wp.on,
      stale,
    };
  } catch (e: any) {
    return {
      online: false,
      selfFound: false,
      tailnet: "unknown",
      myDevices: [],
      otherDevices: [],
      exitNodes: [],
      mullvadCount: 0,
      error: String(e?.message ?? e).split("\n")[0],
      errorKind: typeof e?.kind === "string" ? e.kind : undefined,
    };
  }
}

function menuIcons(online: boolean): Image.ImageLike {
  const style = getPreferenceValues<Preferences.Menubar>().menubarIconStyle ?? "tscli_logo";
  if (style === "status_dot") return online ? "menubar-connected.png" : "menubar-offline.png";
  return "menubar.png";
}

/**
 * COMPARISON #14 — Menu Bar (🟡: API-sourced state, refresh cadence = the
 * `refreshInterval` preference, no local connect/disconnect actions — ADR-0004).
 * UX: first paint comes from the persisted snapshot (LocalStorage read ≈ms) so
 * opening the menu never waits on the API; the live refresh replaces it
 * in-place (subtitle shows "· cached …" while snapshot data is on screen).
 */
export default function MenuBar() {
  const [state, setState] = useState<MenuState | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const p = getPreferenceValues<Preferences.Menubar>();

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const refresh = async () => {
      const m = await loadMenuState();
      if (!alive) return;
      if (m.stale) {
        // Offline fallback: keep the previous apparent age, never renew it.
        const snap = await loadMenuSnapshot<MenuState>();
        m.snapshotAt = snap?.at;
      }
      setState(m);
      if (!m.error && !m.stale) void saveMenuSnapshot(m);
    };
    void (async () => {
      const snap = await loadMenuSnapshot<MenuState>();
      if (alive && snap) {
        setState({ ...snap.state, fromSnapshot: true, snapshotAt: snap.at });
      }
      try {
        await refresh();
      } finally {
        if (alive) setInitialLoading(false);
      }
      // Self-poll at the refreshInterval cadence; the 1m manifest tick stays as
      // a watchdog for process recycling (NFR-1).
      timer = setInterval(() => void refresh(), Math.max(5_000, backgroundTtlMs()));
    })();
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, []);

  const s: MenuState = state ?? {
    online: false,
    selfFound: false,
    tailnet: "…",
    myDevices: [],
    otherDevices: [],
    exitNodes: [],
    mullvadCount: 0,
    fromSnapshot: true,
  };

  const titleParts: string[] = [];
  if (p.menubarShowHostname !== false && s.hostname) titleParts.push(s.hostname);
  if (p.menubarShowIP && s.ip) titleParts.push(s.ip);
  if (p.menubarShowTailnetName !== false && s.tailnet) titleParts.push(s.tailnet);

  const copyDevice = async (name: string, knownIp?: string) => {
    if (knownIp) {
      await Clipboard.copy(knownIp);
      await showHUD(`Copied ${knownIp}`);
      return;
    }
    const d = (await listDevices()).find((x) => deviceLabel(x) === name);
    const ip = d ? primaryIp(d) : undefined;
    if (ip) {
      await Clipboard.copy(ip);
      await showHUD(`Copied ${ip}`);
    } else {
      await showHUD("No IP found for device");
    }
  };

  const launch = (name: string) => async () => {
    try {
      await launchCommand({ name, type: LaunchType.UserInitiated });
    } catch (e) {
      await showToast({ style: Toast.Style.Failure, title: "Could not open command", message: String(e) });
    }
  };

  const deviceRows = (list: MenuRow[], section: string) => (
    <MenuBarExtra.Section title={section}>
      {list.length === 0 && <MenuBarExtra.Item title="none" />}
      {list.map((r) => (
        <MenuBarExtra.Item
          key={r.label}
          title={r.label}
          subtitle={r.path ?? (r.online ? "online" : "offline")}
          icon={{
            source: r.online ? Icon.CircleFilled : Icon.Circle,
            tintColor: r.online ? Color.Green : Color.SecondaryText,
          }}
          onAction={() => copyDevice(r.label, r.ip)}
          tooltip={r.ip ? `Copy IP · ${r.ip}` : "No IP"}
        />
      ))}
    </MenuBarExtra.Section>
  );

  return (
    <MenuBarExtra
      icon={menuIcons(s.online)}
      title={titleParts.join(" · ")}
      tooltip={`Tailscale via tscli · ${s.tailnet}`}
      isLoading={initialLoading}
    >
      <MenuBarExtra.Section title="Status">
        <MenuBarExtra.Item
          title={
            s.error
              ? "API error"
              : s.selfFound
                ? s.online
                  ? "Online (API)"
                  : "Offline / last seen"
                : "Self device not resolved"
          }
          subtitle={
            (s.error ??
              (s.online
                ? "connected per API"
                : s.lastSeen
                  ? `last seen ${relTime(s.lastSeen)}`
                  : "no API record match")) +
            (s.fromSnapshot
              ? ` · ${s.snapshotAt ? `cached ${relTime(new Date(s.snapshotAt).toISOString()) ?? "earlier"}` : "loading…"}`
              : "") +
            (s.stale ? " · stale (offline fallback)" : "")
          }
          icon={{
            source: s.error ? Icon.ExclamationMark : s.online ? Icon.CircleFilled : Icon.Circle,
            tintColor: s.error ? Color.Red : s.online ? Color.Green : Color.SecondaryText,
          }}
        />
        <MenuBarExtra.Item title={`Tailnet: ${s.tailnet}`} icon={Icon.Network} />
        {s.error && GUIDE_KINDS.includes(s.errorKind ?? "") && (
          <MenuBarExtra.Item
            title="Set up tscli"
            subtitle="Binary, version, or credentials need attention — open the guide"
            icon={{ source: Icon.Wrench, tintColor: Color.Red }}
            tooltip="Jump to the guided setup checklist (All Devices command)"
            onAction={() => void launchRecoveryCommand("devices", "Could not open All Devices")}
          />
        )}
        <MenuBarExtra.Item
          title={s.wpOn === false ? "Write Protection: OFF (writes allowed)" : "Write Protection: ON"}
          icon={s.wpOn === false ? Icon.LockUnlocked : Icon.Lock}
          onAction={launch("write-protection")}
          tooltip="Open the Write Protection control"
        />
      </MenuBarExtra.Section>

      {s.dataplane && (
        <MenuBarExtra.Section title="Local Data-Plane (Surge)">
          <MenuBarExtra.Item
            title={`Module: ${s.dataplane.state}`}
            subtitle={s.dataplane.summary}
            icon={{
              source: s.dataplane.state === "ready" ? Icon.CircleFilled : Icon.Circle,
              tintColor: s.dataplane.state === "ready" ? Color.Green : Color.SecondaryText,
            }}
          />
          <MenuBarExtra.Item
            title={`Paths: ${s.dataplane.direct} direct · ${s.dataplane.relay} relay`}
            icon={Icon.ArrowLeftRight}
          />
          <MenuBarExtra.Item
            title={s.dataplane.derpOnly ? "DERP-only (no P2P possible yet)" : `Home DERP: ${s.dataplane.home ?? "—"}`}
            icon={s.dataplane.derpOnly ? Icon.ExclamationMark : Icon.Globe}
          />
        </MenuBarExtra.Section>
      )}

      {deviceRows(s.myDevices, `My Devices · ${s.myDevices.length}`)}
      {deviceRows(
        s.otherDevices,
        `Other Devices · ${s.otherDevices.length}${s.mullvadCount ? ` (mullvad ${s.mullvadCount} hidden)` : ""}`,
      )}
      {deviceRows(s.exitNodes, "Exit Nodes (view only)")}

      <MenuBarExtra.Section title="Actions">
        <MenuBarExtra.Item title="Switch Tailnet…" icon={Icon.ArrowLeftRight} onAction={launch("switch-tailnet")} />
        <MenuBarExtra.Item title="Run Doctor" icon={Icon.Wrench} onAction={launch("doctor")} />
        <MenuBarExtra.Item
          title="Open Admin Console"
          icon={Icon.Globe}
          onAction={() => open(p.adminConsoleURL?.trim() || "https://login.tailscale.com/admin/machines")}
        />
        <MenuBarExtra.Item
          title="Exit Node / Connect: use Surge or Tailscale client"
          icon={Icon.Info}
          tooltip="Not available via the Tailscale API"
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
