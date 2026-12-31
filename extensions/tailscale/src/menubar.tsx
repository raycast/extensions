import {
  Clipboard,
  Color,
  getPreferenceValues,
  Icon,
  Image,
  LaunchType,
  launchCommand,
  MenuBarExtra,
  open,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { useState } from "react";
import { appBundleFor, resolveCli, tailscale, tailscaleSync } from "./lib/cli";
import { getErrorDetails, openDoctor, openDoctorWithFailure, reportWindowlessFailure } from "./lib/errors";
import {
  type Account,
  accountLabeler,
  connectionLabel,
  connectAndWait,
  countryFlag,
  getDevices,
  isMullvad,
  isOnline,
  parseAccounts,
  placeName,
  setExitNode,
  sortDevices,
  switchAccount,
} from "./lib/tailscale";
import type { Device, StatusResponse } from "./lib/types";

type IconPair = { connected: Image.ImageLike; disconnected: Image.ImageLike };

// Light and dark files rather than a tintColor: a tint paints every dot one solid color, losing the dim dots.
const LOGO_ICONS: IconPair = {
  connected: { source: { light: "menubar-connected-light.svg", dark: "menubar-connected-dark.svg" } },
  disconnected: { source: { light: "menubar-disconnected-light.svg", dark: "menubar-disconnected-dark.svg" } },
};

const ICONS: Record<Preferences.Menubar["iconStyle"], IconPair> = {
  menubar_logo: LOGO_ICONS,
  command_icon: { connected: { source: "command-icon.png" }, disconnected: LOGO_ICONS.disconnected },
  connected: {
    connected: { source: { light: "connected_light.png", dark: "connected_dark.png" } },
    disconnected: { source: { light: "lastseen_light.png", dark: "lastseen_dark.png" } },
  },
  link_emoji: { connected: "🔗", disconnected: "⛓️‍💥" },
};

const onlineDot = { source: Icon.CircleFilled, tintColor: Color.Green };
const offlineDot = { source: Icon.Circle, tintColor: Color.SecondaryText };
const MENU_TIMEOUT_MS = 3_000;

type MenuState = {
  status?: StatusResponse;
  accounts: Account[];
  accountsError?: unknown;
  cliPath?: string;
  problem?: unknown;
};

function loadAccounts(cliPath: string): Pick<MenuState, "accounts" | "accountsError"> {
  try {
    return { accounts: parseAccounts(tailscaleSync(["switch", "--list"], cliPath, MENU_TIMEOUT_MS)) };
  } catch (accountsError) {
    return { accounts: [], accountsError };
  }
}

function loadMenuState(): MenuState {
  let cliPath: string;
  try {
    cliPath = resolveCli().path;
  } catch (problem) {
    return { accounts: [], problem };
  }
  try {
    const status = JSON.parse(tailscaleSync(["status", "--json"], cliPath, MENU_TIMEOUT_MS)) as StatusResponse;
    return { status, cliPath, ...(isOnline(status) ? loadAccounts(cliPath) : { accounts: [] }) };
  } catch (problem) {
    return { accounts: [], cliPath, problem };
  }
}

async function run<T>(work: () => Promise<T>, success: string | ((result: T) => string), failureTitle: string) {
  try {
    const result = await work();
    await showHUD(typeof success === "function" ? success(result) : success);
  } catch (error) {
    await reportWindowlessFailure(error, failureTitle);
  }
}

function chooseExitNode(node: Device | undefined) {
  return run(
    () => setExitNode(node, false),
    node ? `Using ${node.name} as exit node` : "Exit node turned off",
    "Couldn’t change the exit node",
  );
}

async function copy(value: string, label: string) {
  await Clipboard.copy(value);
  await showHUD(`Copied ${label}`);
}

async function openAdminConsoleCommand() {
  try {
    await launchCommand({ name: "admin", type: LaunchType.UserInitiated });
  } catch (error) {
    await reportWindowlessFailure(error, "Couldn’t open the Admin Console");
  }
}

function statusLine(state: MenuState): string {
  return state.problem ? getErrorDetails(state.problem).title : connectionLabel(state.status);
}

function mullvadTitle(node: Device): string {
  if (!node.location) return node.name;
  return `${countryFlag(node.location.CountryCode) ?? ""} ${placeName(node.location)} · ${node.name}`.trim();
}

function DeviceSubmenu({ device }: { device: Device }) {
  const { ipv4, ipv6, magicDNS } = device;
  return (
    <MenuBarExtra.Submenu title={device.name} icon={device.online ? onlineDot : offlineDot}>
      {ipv4 && <MenuBarExtra.Item title="Copy IPv4" subtitle={ipv4} onAction={() => copy(ipv4, "IPv4")} />}
      {magicDNS && (
        <MenuBarExtra.Item title="Copy MagicDNS" subtitle={magicDNS} onAction={() => copy(magicDNS, "MagicDNS name")} />
      )}
      {ipv6 && <MenuBarExtra.Item title="Copy IPv6" onAction={() => copy(ipv6, "IPv6")} />}
    </MenuBarExtra.Submenu>
  );
}

export default function MenuBar() {
  const prefs = getPreferenceValues<Preferences.Menubar>();
  // The menu bar is unloaded after an action unless it is still loading; staying loaded
  // and re-rendering shows the new state at once instead of at the next 10-second tick.
  const [busy, setBusy] = useState(false);
  const [, setRenderCount] = useState(0);
  const act = (action: () => Promise<void>) => async () => {
    setBusy(true);
    try {
      await action();
    } finally {
      setRenderCount((count) => count + 1);
      setBusy(false);
    }
  };
  const state = loadMenuState();
  const { status } = state;
  const online = isOnline(status);

  const devices = online && status ? sortDevices(getDevices(status)) : [];
  const self = devices.find((device) => device.self);
  const activeExitNode = devices.find((device) => device.exitnode);
  const peers = devices.filter((d) => !d.self && !isMullvad(d));
  const myDevices = peers.filter((d) => d.userid === self?.userid);
  const otherDevices = peers.filter((d) => d.userid !== self?.userid);
  const exitNodes = devices.filter((d) => d.exitnodeoption && !isMullvad(d));
  const mullvadNodes = devices.filter((d) => d.exitnodeoption && isMullvad(d));

  const user = status?.Self ? status.User?.[String(status.Self.UserID)] : undefined;
  const label = accountLabeler(state.accounts);
  const accountTitle = user?.LoginName ?? "Account";
  const accountIcon: Image.ImageLike = user?.ProfilePicURL
    ? { source: user.ProfilePicURL, mask: Image.Mask.Circle }
    : Icon.PersonCircle;
  const canSwitchAccounts = state.accounts.length > 1 || !!state.accountsError;
  const tailnetName = status?.CurrentTailnet?.Name;
  const appBundle = appBundleFor(state.cliPath);

  let barTitle = "";
  if (online) {
    const parts = [
      prefs.showHostname && status?.Self?.HostName,
      prefs.showIP && self?.ipv4,
      prefs.showTailnetName && tailnetName,
      activeExitNode && `via ${activeExitNode.name}`,
    ];
    barTitle = parts.filter(Boolean).join(" · ");
  }

  return (
    <MenuBarExtra
      isLoading={busy}
      icon={(ICONS[prefs.iconStyle] ?? LOGO_ICONS)[online ? "connected" : "disconnected"]}
      title={barTitle || undefined}
      tooltip={`Tailscale: ${statusLine(state)}`}
    >
      <MenuBarExtra.Section title={`Tailscale · ${statusLine(state)}`}>
        {online ? (
          <MenuBarExtra.Item
            title="Disconnect"
            icon={Icon.Plug}
            onAction={act(() => run(() => tailscale(["down"]), "Disconnected", "Couldn’t disconnect"))}
          />
        ) : status?.BackendState === "Stopped" ? (
          <MenuBarExtra.Item
            title="Connect"
            icon={Icon.Plug}
            onAction={act(() =>
              run(connectAndWait, (status) => `Connected on ${status.MagicDNSSuffix}`, "Couldn’t connect"),
            )}
          />
        ) : (
          <MenuBarExtra.Item title="Run Doctor…" icon={Icon.Heartbeat} onAction={() => openDoctor()} />
        )}
      </MenuBarExtra.Section>

      {online && !canSwitchAccounts && (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            title={accountTitle}
            icon={accountIcon}
            tooltip="Copy account name"
            onAction={() => copy(accountTitle, "account name")}
          />
        </MenuBarExtra.Section>
      )}

      {online && canSwitchAccounts && (
        <MenuBarExtra.Section>
          <MenuBarExtra.Submenu title={accountTitle} icon={accountIcon}>
            {state.accounts.map((account) => (
              <MenuBarExtra.Item
                key={account.id}
                title={label(account)}
                icon={account.active ? Icon.Checkmark : undefined}
                onAction={
                  account.active
                    ? undefined
                    : act(() =>
                        run(() => switchAccount(account), `Switched to ${label(account)}`, "Couldn’t switch accounts"),
                      )
                }
              />
            ))}
            {!!state.accountsError && (
              <MenuBarExtra.Item
                title="Couldn’t load accounts"
                icon={Icon.Warning}
                onAction={() => openDoctorWithFailure(state.accountsError, "Couldn’t load accounts")}
              />
            )}
          </MenuBarExtra.Submenu>
        </MenuBarExtra.Section>
      )}

      {online && self && (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            title={`This Device: ${self.name}${self.ipv4 ? ` (${self.ipv4})` : ""}`}
            tooltip="Copy IPv4"
            onAction={() => self.ipv4 && copy(self.ipv4, "IP address")}
            alternate={
              <MenuBarExtra.Item
                title={`Copy MagicDNS: ${self.magicDNS}`}
                onAction={() => copy(self.magicDNS, "MagicDNS name")}
              />
            }
          />
          <MenuBarExtra.Submenu title="Network Devices" icon={Icon.Network}>
            <MenuBarExtra.Section title="My Devices">
              {myDevices.map((device) => (
                <DeviceSubmenu key={device.key} device={device} />
              ))}
            </MenuBarExtra.Section>
            {otherDevices.length > 0 && (
              <MenuBarExtra.Section title="Tailnet Devices">
                {otherDevices.map((device) => (
                  <DeviceSubmenu key={device.key} device={device} />
                ))}
              </MenuBarExtra.Section>
            )}
          </MenuBarExtra.Submenu>
          <MenuBarExtra.Submenu
            title={activeExitNode ? `Exit Node: ${activeExitNode.name}` : "Exit Nodes"}
            icon={Icon.Globe}
          >
            <MenuBarExtra.Item
              title="None"
              icon={activeExitNode ? undefined : Icon.Checkmark}
              onAction={activeExitNode ? act(() => chooseExitNode(undefined)) : undefined}
            />
            {exitNodes.map((node) => (
              <MenuBarExtra.Item
                key={node.key}
                title={node.name}
                icon={node.exitnode ? Icon.Checkmark : node.online ? onlineDot : offlineDot}
                onAction={act(() => chooseExitNode(node))}
              />
            ))}
            {mullvadNodes.length > 0 && (
              <MenuBarExtra.Submenu title="Mullvad" icon={Icon.Lock}>
                {mullvadNodes.map((node) => (
                  <MenuBarExtra.Item
                    key={node.key}
                    title={mullvadTitle(node)}
                    icon={node.exitnode ? Icon.Checkmark : undefined}
                    onAction={act(() => chooseExitNode(node))}
                  />
                ))}
              </MenuBarExtra.Submenu>
            )}
            {exitNodes.length === 0 && mullvadNodes.length === 0 && (
              <MenuBarExtra.Item title="No exit nodes in your tailnet" />
            )}
          </MenuBarExtra.Submenu>
        </MenuBarExtra.Section>
      )}

      <MenuBarExtra.Section>
        {appBundle && (
          <MenuBarExtra.Item title="Open Tailscale" icon={{ fileIcon: appBundle }} onAction={() => open(appBundle)} />
        )}
        {(online || status?.BackendState === "Stopped") && (
          <MenuBarExtra.Item title="Run Doctor…" icon={Icon.Heartbeat} onAction={() => openDoctor()} />
        )}
        <MenuBarExtra.Item title="Admin Console" icon={Icon.Globe} onAction={openAdminConsoleCommand} />
        <MenuBarExtra.Item title="Preferences…" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
