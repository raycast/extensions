import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useEffect, useRef } from "react";
import {
  NetworkService,
  normalizeHardwarePort,
  openNetworkSettings,
  transitionLabel,
  useNetworkServices,
} from "../network-services";
import { getVpnStatus } from "../store";

// While the card is on screen the widget keeps running, so it follows changes made elsewhere. The
// other commands record every change in LocalStorage, which is cheap to read often. A full read
// every so often also catches a VPN changed outside Raycast, such as in System Settings.
const SIGNAL_POLL_MS = 1_000;
const FULL_REFRESH_MS = 15_000;

// The hook stops watching a service that has not settled after about 30 seconds and leaves it in
// transition, so the pause for a settling service has to end on its own as well
const SETTLE_PAUSE_MS = 40_000;

// A widget list shows at most 12 items, and Raycast drops the rest with a warning
const MAX_ITEMS = 12;

export default function VpnServices() {
  const {
    isLoading,
    error,
    favoriteServices,
    otherServices,
    invalidServices,
    hideInvalidDevices,
    refreshServices,
    refreshServicesFromAction,
    getActionForService,
  } = useNetworkServices({ withFavorites: true });

  // Each refresh marks the hook as loading again. Only the first load should hold the card back:
  // a refresh swaps in every service at once, so the card is never saved half-loaded, and a card
  // on screen should not show a spinner every time it checks.
  const hasLoaded = useRef(false);
  if (!isLoading) hasLoaded.current = true;
  const isFirstLoad = isLoading && !hasLoaded.current;

  const services = [...favoriteServices, ...otherServices, ...(hideInvalidDevices ? [] : invalidServices)];

  // The timers below outlive each render, so they read the latest services through a ref
  const settlingSince = useRef<number | undefined>(undefined);
  settlingSince.current = services.some((service) => transitionLabel(service.status))
    ? (settlingSince.current ?? Date.now())
    : undefined;

  useEffect(() => {
    if (isFirstLoad) return;

    let lastSignal: number | undefined;
    let lastRefresh = Date.now();

    const check = async () => {
      // A service in transition is already being watched until it settles, and a read now could
      // still see the status from before the request and snap it back
      if (settlingSince.current !== undefined && Date.now() - settlingSince.current < SETTLE_PAUSE_MS) return;

      const signal = (await getVpnStatus())?.timestamp ?? 0;
      const signalled = lastSignal !== undefined && signal > lastSignal;
      lastSignal = signal;

      if (signalled || Date.now() - lastRefresh >= FULL_REFRESH_MS) {
        lastRefresh = Date.now();
        await refreshServices();
      }
    };

    const timer = setInterval(() => {
      check().catch((err) => console.error("Error checking for VPN status changes:", err));
    }, SIGNAL_POLL_MS);

    return () => clearInterval(timer);
  }, [isFirstLoad]);

  return (
    <Widget.List
      isLoading={isFirstLoad}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action
            title="Show Network Services"
            icon={Icon.List}
            onAction={() => launchCommand({ name: "index", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refreshServicesFromAction} />
          <Action title="Open Network Settings" icon={Icon.Gear} onAction={openNetworkSettings} />
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState title="Couldn't read network services" subtitle={error.message} />
      ) : (
        <Widget.EmptyState title="No VPN services" subtitle="Add one in Network Settings" />
      )}
      {error && services.length > 0 && (
        // The empty state only shows on an empty card, and a failed refresh keeps the services it
        // had, so the error goes first among them rather than leaving old statuses looking current
        <Widget.List.Item
          key="refresh-error"
          id="refresh-error"
          title="Couldn't refresh"
          subtitle={{ value: error.message, color: Color.Red }}
          icon={{ value: { source: Icon.Warning, tintColor: Color.Red }, tooltip: error.message }}
          actions={
            <ActionPanel>
              <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refreshServicesFromAction} />
            </ActionPanel>
          }
        />
      )}
      {services.slice(0, error ? MAX_ITEMS - 1 : MAX_ITEMS).map(renderService)}
    </Widget.List>
  );

  function renderService(service: NetworkService) {
    const { actionName, action } = getActionForService(service);
    const look = statusLook[service.status];
    const type = normalizeHardwarePort(service.hardwarePort, service.name);

    return (
      <Widget.List.Item
        key={service.id}
        id={service.id}
        title={service.name}
        subtitle={{ value: look.label, color: look.color }}
        icon={{ value: { source: look.icon, tintColor: look.color }, tooltip: look.label }}
        accessories={type ? [{ text: type }] : undefined}
        actions={
          <ActionPanel>
            {actionName && action && (
              <Action
                title={actionName}
                icon={service.status === "connected" ? Icon.Eject : Icon.Plug}
                onAction={action}
              />
            )}
            <Action title="Open Network Settings" icon={Icon.Gear} onAction={openNetworkSettings} />
          </ActionPanel>
        }
      />
    );
  }
}

// Raycast never colours a widget from its values, so the status brings its own colour
const statusLook: Record<NetworkService["status"], { label: string; icon: Icon; color: Color }> = {
  connected: { label: "Connected", icon: Icon.CheckCircle, color: Color.Green },
  connecting: { label: "Connecting…", icon: Icon.CircleEllipsis, color: Color.Orange },
  disconnecting: { label: "Disconnecting…", icon: Icon.CircleEllipsis, color: Color.Orange },
  disconnected: { label: "Disconnected", icon: Icon.Circle, color: Color.SecondaryText },
  invalid: { label: "Unavailable", icon: Icon.XMarkCircle, color: Color.SecondaryText },
};
