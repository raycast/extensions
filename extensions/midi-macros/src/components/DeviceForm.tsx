import { Action, ActionPanel, Alert, confirmAlert, Form, Icon, useNavigation } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import type { Destination } from "../core/destinations";
import type { ChannelMessage, Device, Preset, TransportAction, TransportProfile } from "../core/model";
import { deleteDevice, upsertDevice } from "../storage";
import { listDestinations } from "../midi-bridge";

type TransportType = TransportProfile["type"];

const BANK_SELECTS: { value: Device["bankSelect"]; title: string }[] = [
  { value: "none", title: "None" },
  { value: "cc0", title: "CC 0 (MSB)" },
  { value: "cc32", title: "CC 32 (LSB)" },
  { value: "both", title: "CC 0 and CC 32 (14-bit)" },
];

/**
 * Add/edit form for a device. The same form serves both: `device` is undefined when
 * adding and the existing device when editing. `onSaved` lets the caller revalidate its list once
 * the store changes, since this form owns the write.
 */
export function DeviceForm({ device, onSaved }: { device?: Device; onSaved?: () => void }) {
  const { pop } = useNavigation();

  // Live ports fill the dropdown. An edit of an offline device keeps working because its stored
  // port is injected as an extra option below, so the user never loses the saved selection.
  const { data: destinations = [], isLoading } = useCachedPromise(listDestinations);

  const [name, setName] = useState(device?.name ?? "");
  const [portUniqueId, setPortUniqueId] = useState<string>(device ? String(device.port.uniqueId) : "");
  const [channel, setChannel] = useState<string>(String(device?.channel ?? 1));
  const [programBase, setProgramBase] = useState<string>(String(device?.programBase ?? 0));
  const [bankSelect, setBankSelect] = useState<Device["bankSelect"]>(device?.bankSelect ?? "none");
  const [transportType, setTransportType] = useState<TransportType>(device?.transport.type ?? "none");
  const [mmcDeviceId, setMmcDeviceId] = useState<string>(
    device?.transport.type === "mmc" ? String(device.transport.deviceId) : "127",
  );

  const [nameError, setNameError] = useState<string>();
  const [portError, setPortError] = useState<string>();

  const portOptions = buildPortOptions(destinations, device?.port);

  // Custom transport has no editor: it only arrives through an import, and is kept intact on edit.
  const hasCustomTransport = device?.transport.type === "custom";

  async function handleSubmit() {
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      setNameError("Give the device a name");
      return;
    }
    if (portUniqueId === "") {
      setPortError("Choose a port");
      return;
    }

    const selected = portOptions.find((option) => option.value === portUniqueId);
    if (selected === undefined) {
      setPortError("Choose a port");
      return;
    }

    let transport: TransportProfile;
    try {
      transport = buildTransport(transportType, mmcDeviceId, device?.transport);
    } catch (error) {
      await showFailureToast(error, { title: "Invalid transport" });
      return;
    }

    const next: Device = {
      id: device?.id ?? crypto.randomUUID(),
      name: trimmedName,
      port: { uniqueId: Number(portUniqueId), displayName: selected.displayName },
      channel: Number(channel),
      programBase: Number(programBase) === 1 ? 1 : 0,
      bankSelect,
      transport,
    };

    try {
      await upsertDevice(next);
    } catch (error) {
      await showFailureToast(error, { title: "Could not save device" });
      return;
    }

    onSaved?.();
    pop();
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={device ? "Save Device" : "Add Device"} onSubmit={handleSubmit} icon={Icon.Check} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="Microcosm"
        value={name}
        error={nameError}
        onChange={(value) => {
          setName(value);
          if (nameError) setNameError(undefined);
        }}
      />
      <Form.Dropdown
        id="port"
        title="Port"
        value={portUniqueId}
        error={portError}
        onChange={(value) => {
          setPortUniqueId(value);
          if (portError) setPortError(undefined);
        }}
      >
        <Form.Dropdown.Item value="" title="Choose a port…" />
        {portOptions.map((option) => (
          <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown id="channel" title="Channel" value={channel} onChange={setChannel}>
        {Array.from({ length: 16 }, (_, i) => String(i + 1)).map((value) => (
          <Form.Dropdown.Item key={value} value={value} title={value} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        id="programBase"
        title="Program Base"
        info="The number the hardware shows for its first program."
        value={programBase}
        onChange={setProgramBase}
      >
        <Form.Dropdown.Item value="0" title="0" />
        <Form.Dropdown.Item value="1" title="1" />
      </Form.Dropdown>
      <Form.Dropdown
        id="bankSelect"
        title="Bank Select"
        value={bankSelect}
        onChange={(value) => setBankSelect(value as Device["bankSelect"])}
      >
        {BANK_SELECTS.map((option) => (
          <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
        ))}
      </Form.Dropdown>
      <Form.Separator />
      <Form.Dropdown
        id="transportType"
        title="Transport"
        value={transportType}
        onChange={(value) => setTransportType(value as TransportType)}
      >
        <Form.Dropdown.Item value="none" title="None" />
        <Form.Dropdown.Item value="realtime" title="Realtime (Start, Stop, Continue)" />
        <Form.Dropdown.Item value="mmc" title="MMC (Play, Stop, Record)" />
        {hasCustomTransport && <Form.Dropdown.Item value="custom" title="Custom (from import)" />}
      </Form.Dropdown>
      {transportType === "realtime" && (
        <Form.Description
          title=" "
          text="Realtime transport has no channel, so it reaches everything on this port. It has no Record action."
        />
      )}
      {transportType === "mmc" && (
        <Form.TextField
          id="mmcDeviceId"
          title="MMC Device ID"
          info="0-127. 127 addresses all devices. MMC has no Continue action."
          value={mmcDeviceId}
          onChange={setMmcDeviceId}
        />
      )}
      {transportType === "custom" && (
        <Form.Description title=" " text="This device's custom transport messages are kept as they are." />
      )}
    </Form>
  );
}

type PortOption = { value: string; title: string; displayName: string };

/**
 * Builds the port dropdown. Online destinations come first. The device's stored port is appended
 * when it is not in the live list (offline or renamed), labeled so the user knows it is not
 * currently connected but keeps their saved choice on an edit.
 */
function buildPortOptions(destinations: Destination[], storedPort?: Device["port"]): PortOption[] {
  const options: PortOption[] = destinations.map((destination) => ({
    value: String(destination.uniqueId),
    title: destination.isOnline ? destination.displayName : `${destination.displayName} (offline)`,
    displayName: destination.displayName,
  }));

  if (storedPort && !options.some((option) => option.value === String(storedPort.uniqueId))) {
    options.push({
      value: String(storedPort.uniqueId),
      title: `${storedPort.displayName} (not connected)`,
      displayName: storedPort.displayName,
    });
  }

  return options;
}

/**
 * Turns the form's transport fields into a `TransportProfile`. A `custom` profile keeps whatever
 * actions the device already had (the form has no per-action editor), so editing an existing
 * custom device never silently drops its actions.
 */
function buildTransport(type: TransportType, mmcDeviceId: string, existing?: TransportProfile): TransportProfile {
  switch (type) {
    case "none":
      return { type: "none" };
    case "realtime":
      return { type: "realtime" };
    case "mmc": {
      const deviceId = Number(mmcDeviceId);
      if (!Number.isInteger(deviceId) || deviceId < 0 || deviceId > 127) {
        throw new Error(`MMC device id must be 0-127, got ${mmcDeviceId}`);
      }
      return { type: "mmc", deviceId };
    }
    case "custom": {
      const actions: Partial<Record<TransportAction, ChannelMessage>> =
        existing?.type === "custom" ? existing.actions : {};
      return { type: "custom", actions };
    }
  }
}

/**
 * A device used by any macro is never deleted without a warning. Lists the macros that
 * reference the device in a step, confirms, then deletes. Returns whether the delete happened so
 * the caller can revalidate only on success.
 */
export async function confirmDeleteDevice(device: Device, presets: Preset[]): Promise<boolean> {
  const usedBy = presets
    .filter((preset) => preset.steps.some((step) => "deviceId" in step && step.deviceId === device.id))
    .map((preset) => preset.name);

  const confirmed = await confirmAlert({
    title: `Delete "${device.name}"?`,
    message:
      usedBy.length > 0 ? `Used by: ${usedBy.join(", ")}. Those steps will stop sending.` : "This cannot be undone.",
    primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) {
    return false;
  }

  await deleteDevice(device.id);
  return true;
}
