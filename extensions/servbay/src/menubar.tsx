import { useCallback, useEffect, useState } from "react";
import {
  Color,
  Icon,
  LaunchType,
  MenuBarExtra,
  getPreferenceValues,
  launchCommand,
  showHUD,
} from "@raycast/api";
import {
  Preferences,
  ServBayService,
  controlService,
  formatBytes,
  isServBayInstalled,
  listServBayServices,
  startDatabaseStack,
  stopAllServices,
} from "./lib/servbay";

export default function ServBayMenuBarCommand() {
  const [services, setServices] = useState<ServBayService[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const prefs = getPreferenceValues<Preferences>();

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await listServBayServices();
      setServices(data);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const running = services.filter((s) => s.running);
  const stopped = services.filter((s) => !s.running);
  const totalRss = running.reduce((acc, s) => acc + s.rssBytes, 0);

  if (!isServBayInstalled()) {
    return null;
  }

  if (!isLoading && running.length === 0 && prefs.hideMenuBarWhenIdle) {
    return null;
  }

  const tooltip =
    running.length > 0
      ? `ServBay: ${running.length} running (${formatBytes(totalRss)} RAM)`
      : "ServBay: All services stopped";

  return (
    <MenuBarExtra
      icon={{
        source: running.length > 0 ? Icon.Bolt : Icon.Circle,
        tintColor: running.length > 0 ? Color.Green : undefined,
      }}
      title={running.length > 0 ? String(running.length) : undefined}
      tooltip={tooltip}
      isLoading={isLoading}
    >
      <MenuBarExtra.Section
        title={
          running.length > 0
            ? `Running (${running.length} · ${formatBytes(totalRss)})`
            : "Running (0)"
        }
      >
        {running.length === 0 ? (
          <MenuBarExtra.Item title="No active services" />
        ) : (
          running.map((svc) => {
            const portPart = svc.ports.length > 0 ? `:${svc.ports[0]}` : "";
            const memPart = svc.rssBytes > 0 ? formatBytes(svc.rssBytes) : "";
            const subtitle = [portPart, memPart].filter(Boolean).join(" · ");
            return (
              <MenuBarExtra.Item
                key={svc.id}
                icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
                title={svc.displayName}
                subtitle={subtitle}
                tooltip="Click to stop service"
                onAction={async () => {
                  try {
                    await controlService("stop", svc.service, svc.ctlVersion);
                    await showHUD(`Stopped ${svc.displayName}`);
                  } catch (err) {
                    await showHUD(
                      `Failed to stop ${svc.displayName}: ${err instanceof Error ? err.message : String(err)}`,
                    );
                  } finally {
                    await refresh();
                  }
                }}
              />
            );
          })
        )}
      </MenuBarExtra.Section>

      {stopped.length > 0 && (
        <MenuBarExtra.Section title="Stopped (Click to Start)">
          {stopped.map((svc) => (
            <MenuBarExtra.Item
              key={svc.id}
              icon={{ source: Icon.Circle, tintColor: Color.SecondaryText }}
              title={svc.displayName}
              subtitle={`v${svc.installedVersion}`}
              onAction={async () => {
                try {
                  await controlService("start", svc.service, svc.ctlVersion);
                  await showHUD(`Started ${svc.displayName}`);
                } catch (err) {
                  await showHUD(
                    `Failed to start ${svc.displayName}: ${err instanceof Error ? err.message : String(err)}`,
                  );
                } finally {
                  await refresh();
                }
              }}
            />
          ))}
        </MenuBarExtra.Section>
      )}

      <MenuBarExtra.Section title="Quick Actions">
        <MenuBarExtra.Item
          icon={Icon.Bolt}
          title="Start Database Stack (MySQL + PG)"
          onAction={async () => {
            try {
              await startDatabaseStack(services);
              await showHUD("ServBay database stack started");
            } catch (err) {
              await showHUD(
                `Failed to start DB stack: ${err instanceof Error ? err.message : String(err)}`,
              );
            } finally {
              await refresh();
            }
          }}
        />
        {running.length > 0 && (
          <MenuBarExtra.Item
            icon={Icon.Power}
            title="Stop All Services"
            onAction={async () => {
              try {
                await stopAllServices();
                await showHUD("Stopped all ServBay services");
              } catch (err) {
                await showHUD(
                  `Failed to stop all: ${err instanceof Error ? err.message : String(err)}`,
                );
              } finally {
                await refresh();
              }
            }}
          />
        )}
        <MenuBarExtra.Item
          icon={Icon.AppWindowList}
          title="Open ServBay Services..."
          onAction={() =>
            launchCommand({ name: "services", type: LaunchType.UserInitiated })
          }
        />
        <MenuBarExtra.Item
          icon={Icon.Coin}
          title="Open ServBay Databases..."
          onAction={() =>
            launchCommand({ name: "databases", type: LaunchType.UserInitiated })
          }
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
