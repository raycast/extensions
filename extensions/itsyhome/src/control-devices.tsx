import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  APP_STORE_URL,
  closeTarget,
  deviceTarget,
  encodeTarget,
  formatDeviceState,
  getDeviceInfo,
  isProRequiredError,
  isSensorType,
  listDevices,
  lockTarget,
  openTarget,
  setBrightness,
  setPosition,
  toggleTarget,
  turnOffTarget,
  turnOnTarget,
  unlockTarget,
  WEBSITE_URL,
  type ActionResponse,
  type ListDevice,
} from "./api";

const ICON_FOR_TYPE: Record<string, Icon> = {
  light: Icon.LightBulb,
  switch: Icon.Switch,
  outlet: Icon.Plug,
  fan: Icon.Wind,
  thermostat: Icon.Temperature,
  "heater-cooler": Icon.Temperature,
  lock: Icon.Lock,
  blinds: Icon.AppWindowGrid2x2,
  door: Icon.AppWindowGrid2x2,
  window: Icon.AppWindowGrid2x2,
  "garage-door": Icon.House,
  "security-system": Icon.Shield,
  "humidifier-dehumidifier": Icon.Raindrop,
  "temperature-sensor": Icon.Temperature,
  "humidity-sensor": Icon.Raindrop,
  "motion-sensor": Icon.Eye,
  "occupancy-sensor": Icon.Person,
  "contact-sensor": Icon.LockUnlocked,
  "smoke-sensor": Icon.ExclamationMark,
  "leak-sensor": Icon.Raindrop,
  "carbon-monoxide-sensor": Icon.ExclamationMark,
  "carbon-dioxide-sensor": Icon.ExclamationMark,
  "light-sensor": Icon.Sun,
};

function formatDeviceType(type: string): string {
  return type
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

async function runAction(label: string, fn: () => Promise<ActionResponse>) {
  try {
    const res = await fn();
    if (res.status === "error") {
      await showToast({
        style: Toast.Style.Failure,
        title: label,
        message: res.message || "Failed",
      });
      return;
    }
    if (res.status === "partial") {
      await showToast({
        style: Toast.Style.Failure,
        title: `${label} (partially completed)`,
        message: res.message || "Some devices could not be updated",
      });
      return;
    }
    await showToast({ style: Toast.Style.Success, title: label });
  } catch (err) {
    await showFailureToast(err, { title: "Could not reach Itsyhome" });
  }
}

async function checkStatus(device: ListDevice) {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Checking ${device.name}...`,
  });
  try {
    const info = await getDeviceInfo(deviceTarget(device));
    toast.style = info.reachable ? Toast.Style.Success : Toast.Style.Failure;
    toast.title = device.name;
    toast.message = formatDeviceState(info);
  } catch (err) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not fetch status";
    toast.message = err instanceof Error ? err.message : String(err);
  }
}

export default function ControlDevicesCommand() {
  const { data, isLoading, error, revalidate } = usePromise(listDevices);
  const [selectedRoom, setSelectedRoom] = useState<string>("all");

  const rooms = Array.from(
    new Set((data ?? []).map((device) => device.room || "Other")),
  ).sort((a, b) => a.localeCompare(b));

  const grouped = new Map<string, ListDevice[]>();
  for (const device of data ?? []) {
    const room = device.room || "Other";
    if (selectedRoom !== "all" && room !== selectedRoom) {
      continue;
    }
    const list = grouped.get(room) ?? [];
    list.push(device);
    grouped.set(room, list);
  }

  const proRequired = isProRequiredError(error);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search HomeKit and Home Assistant devices..."
      searchBarAccessory={
        rooms.length > 1 ? (
          <List.Dropdown
            tooltip="Filter by Room"
            value={selectedRoom}
            onChange={setSelectedRoom}
          >
            <List.Dropdown.Item title="All Rooms" value="all" />
            {rooms.map((room) => (
              <List.Dropdown.Item key={room} title={room} value={room} />
            ))}
          </List.Dropdown>
        ) : undefined
      }
    >
      {error ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={
            proRequired ? "Itsyhome Pro required" : "Cannot connect to Itsyhome"
          }
          description={
            proRequired
              ? "The local webhook server requires Itsyhome Pro. Unlock Pro in Itsyhome Settings to control devices from Raycast."
              : "Make sure Itsyhome is running on your Mac with the webhook server enabled (Settings → Webhooks, Pro feature)."
          }
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <Action.OpenInBrowser
                title="Get Itsyhome on the Mac App Store"
                url={APP_STORE_URL}
              />
              <Action.OpenInBrowser
                title="Visit Itsyhome.app"
                url={WEBSITE_URL}
              />
            </ActionPanel>
          }
        />
      ) : (
        Array.from(grouped.entries()).map(([room, devices]) => (
          <List.Section key={room} title={room}>
            {devices.map((device) => {
              const target = deviceTarget(device);
              const sensor = isSensorType(device.type);
              const isLock = device.type === "lock";
              const isGarageOrBlinds =
                device.type === "garage-door" || device.type === "blinds";
              const deepLinkAction = sensor
                ? "info"
                : isLock
                  ? "lock"
                  : isGarageOrBlinds
                    ? "toggle"
                    : "toggle";

              return (
                <List.Item
                  key={`${room}/${device.name}/${device.type}`}
                  title={device.name}
                  subtitle={formatDeviceType(device.type)}
                  icon={{
                    source: ICON_FOR_TYPE[device.type] ?? Icon.House,
                    tintColor: device.reachable
                      ? Color.PrimaryText
                      : Color.SecondaryText,
                  }}
                  accessories={
                    device.reachable
                      ? []
                      : [{ tag: { value: "Offline", color: Color.Orange } }]
                  }
                  actions={
                    <ActionPanel>
                      {sensor ? (
                        <Action
                          title="Check Status"
                          icon={Icon.Info}
                          onAction={() => checkStatus(device)}
                        />
                      ) : isLock ? (
                        <>
                          <Action
                            title="Lock"
                            icon={Icon.Lock}
                            onAction={() =>
                              runAction(`Locked ${device.name}`, () =>
                                lockTarget(target),
                              )
                            }
                          />
                          <Action
                            title="Unlock"
                            icon={Icon.LockUnlocked}
                            onAction={() =>
                              runAction(`Unlocked ${device.name}`, () =>
                                unlockTarget(target),
                              )
                            }
                          />
                        </>
                      ) : isGarageOrBlinds ? (
                        <>
                          <Action
                            title="Open"
                            icon={Icon.ChevronUp}
                            onAction={() =>
                              runAction(`Opened ${device.name}`, () =>
                                openTarget(target),
                              )
                            }
                          />
                          <Action
                            title="Close"
                            icon={Icon.ChevronDown}
                            onAction={() =>
                              runAction(`Closed ${device.name}`, () =>
                                closeTarget(target),
                              )
                            }
                          />
                          <Action
                            title="Toggle"
                            icon={Icon.Switch}
                            onAction={() =>
                              runAction(`Toggled ${device.name}`, () =>
                                toggleTarget(target),
                              )
                            }
                          />
                        </>
                      ) : (
                        <>
                          <Action
                            title="Toggle"
                            icon={Icon.Switch}
                            onAction={() =>
                              runAction(`Toggled ${device.name}`, () =>
                                toggleTarget(target),
                              )
                            }
                          />
                          <Action
                            title="Turn on"
                            icon={Icon.Power}
                            onAction={() =>
                              runAction(`Turned on ${device.name}`, () =>
                                turnOnTarget(target),
                              )
                            }
                          />
                          <Action
                            title="Turn off"
                            icon={Icon.CircleDisabled}
                            onAction={() =>
                              runAction(`Turned off ${device.name}`, () =>
                                turnOffTarget(target),
                              )
                            }
                          />
                        </>
                      )}
                      {device.type === "light" && (
                        <ActionPanel.Submenu
                          title="Set Brightness"
                          icon={Icon.Sun}
                        >
                          {[25, 50, 75, 100].map((level) => (
                            <Action
                              key={level}
                              title={`${level}%`}
                              onAction={() =>
                                runAction(`${device.name} → ${level}%`, () =>
                                  setBrightness(target, level),
                                )
                              }
                            />
                          ))}
                        </ActionPanel.Submenu>
                      )}
                      {device.type === "blinds" && (
                        <ActionPanel.Submenu
                          title="Set Position"
                          icon={Icon.ArrowsExpand}
                        >
                          {[
                            { label: "Open (100%)", value: 100 },
                            { label: "Half (50%)", value: 50 },
                            { label: "Closed (0%)", value: 0 },
                          ].map((pos) => (
                            <Action
                              key={pos.value}
                              title={pos.label}
                              onAction={() =>
                                runAction(`${device.name} → ${pos.label}`, () =>
                                  setPosition(target, pos.value),
                                )
                              }
                            />
                          ))}
                        </ActionPanel.Submenu>
                      )}
                      {!sensor && (
                        <Action
                          title="Check Status"
                          icon={Icon.Info}
                          shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
                          onAction={() => checkStatus(device)}
                        />
                      )}
                      <Action.CopyToClipboard
                        title="Copy Deep Link"
                        shortcut={Keyboard.Shortcut.Common.Copy}
                        content={`itsyhome://${deepLinkAction}/${encodeTarget(target)}`}
                      />
                      <Action
                        title="Refresh Devices"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={revalidate}
                      />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        ))
      )}
    </List>
  );
}
