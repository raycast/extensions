import { Action, ActionPanel, Color, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { confirmDeleteDevice, DeviceForm } from "./components/DeviceForm";
import { TransferActions } from "./components/TransferActions";
import { CC_ALL_NOTES_OFF, encodeControlChange } from "./core/encoding";
import { describe } from "./core/errors";
import { matchDevicePort, portRemaps } from "./core/matching";
import type { Device } from "./core/model";
import type { ScheduledMessage } from "./core/sending";
import { listDestinations, send } from "./midi-bridge";
import { loadStore, savePortRemaps } from "./storage";

/**
 * Manage Devices is the canonical "what MIDI do I have" view. It loads saved devices and
 * the live destination list together, shows each device's connection state, and offers add, edit,
 * test and delete. The live list also powers the port dropdown inside the form.
 */
export default function Command() {
  const { data, isLoading, revalidate, error } = useCachedPromise(async () => {
    const [store, destinations] = await Promise.all([loadStore(), listDestinations()]);
    return { devices: store.devices, presets: store.presets, destinations };
  });

  useEffect(() => {
    if (error) {
      showFailureToast(error, { title: "Could not load devices" });
    }
  }, [error]);

  const devices = data?.devices ?? [];
  const presets = data?.presets ?? [];
  const destinations = data?.destinations ?? [];

  const addAction = (
    <Action.Push
      title="Add Device"
      icon={Icon.Plus}
      target={<DeviceForm onSaved={revalidate} />}
      shortcut={Keyboard.Shortcut.Common.New}
    />
  );

  // Surfaced in place of the empty view when the load fails, keeping any cached rows visible.
  const retryAction = (
    <Action
      title="Retry"
      icon={Icon.ArrowClockwise}
      onAction={revalidate}
      shortcut={Keyboard.Shortcut.Common.Refresh}
    />
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search devices">
      {error ? (
        <List.EmptyView
          title="Could not load devices"
          description={describe(error)}
          icon={Icon.ExclamationMark}
          actions={
            <ActionPanel>
              {retryAction}
              {addAction}
              <TransferActions revalidate={revalidate} />
            </ActionPanel>
          }
        />
      ) : isLoading ? null : (
        // Only once loaded, so "No devices yet" never flashes before the saved data arrives.
        <List.EmptyView
          title="No devices yet"
          description="Add the MIDI gear your macros send to."
          icon={Icon.Plug}
          actions={
            <ActionPanel>
              {addAction}
              <TransferActions revalidate={revalidate} />
            </ActionPanel>
          }
        />
      )}
      {devices.map((device) => {
        const match = matchDevicePort(destinations, device.port);
        const connected = match.status === "matched";
        return (
          <List.Item
            key={device.id}
            icon={Icon.Plug}
            title={device.name}
            subtitle={device.port.displayName}
            accessories={[
              { text: `Ch ${device.channel}` },
              {
                tag: connected
                  ? { value: "Connected", color: Color.Green }
                  : { value: "Not connected", color: Color.SecondaryText },
              },
            ]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Edit Device"
                  icon={Icon.Pencil}
                  target={<DeviceForm device={device} onSaved={revalidate} />}
                />
                <Action
                  title="Send Test"
                  icon={Icon.Bolt}
                  onAction={() => sendTest(device, destinations, revalidate)}
                  shortcut={{ modifiers: ["cmd"], key: "t" }}
                />
                {addAction}
                <Action
                  title="Delete Device"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["ctrl"], key: "x" }}
                  onAction={async () => {
                    if (await confirmDeleteDevice(device, presets)) {
                      revalidate();
                    }
                  }}
                />
                <TransferActions revalidate={revalidate} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

/**
 * Sends one All Notes Off to a device, resolving its port the same way sending does. It silences
 * rather than plays, so a stray press cannot leave a note hanging on real gear. An
 * unavailable device is surfaced as a failure toast rather than sending to a guessed port.
 */
async function sendTest(
  device: Device,
  destinations: Awaited<ReturnType<typeof listDestinations>>,
  revalidate: () => void,
) {
  const match = matchDevicePort(destinations, device.port);
  if (match.status !== "matched") {
    await showFailureToast(new Error(`${device.name} is not connected`), { title: "Cannot send test" });
    return;
  }

  const message: ScheduledMessage = {
    uniqueId: match.uniqueId,
    bytes: encodeControlChange({ controller: CC_ALL_NOTES_OFF, value: 0, channel: device.channel }),
    offsetMs: 0,
  };

  try {
    const [result] = await send([message]);
    // A renumbered port is saved here too, then reloaded so Edit Device shows the id now in use.
    const remaps = portRemaps([device], destinations);
    if (remaps.length > 0) {
      await savePortRemaps(remaps);
      revalidate();
    }
    if (result.isSent) {
      await showToast({ style: Toast.Style.Success, title: `Test sent to ${device.name}` });
    } else {
      await showFailureToast(new Error(result.error), { title: `Test failed for ${device.name}` });
    }
  } catch (error) {
    await showFailureToast(error, { title: `Test failed for ${device.name}` });
  }
}
