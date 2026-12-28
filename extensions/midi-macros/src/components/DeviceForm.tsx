import { Action, ActionPanel, Alert, confirmAlert, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import type { Destination } from "../core/destinations";
import { nameError } from "../core/forms";
import type { ChannelMessage, Device, Preset, TransportAction, TransportProfile } from "../core/model";
import { macrosBrokenByDevice } from "../core/preset";
import { deleteDevice, loadStore, upsertDevice } from "../storage";
import { listDestinations } from "../midi-bridge";

interface DeviceFormValues {
  name: string;
  port: string;
  channel: string;
  programBase: string;
  bankSelect: string;
  transportType: string;
  mmcDeviceId: string;
}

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

  const portOptions = buildPortOptions(destinations, device?.port);

  // Custom transport has no editor: it only arrives through an import, and is kept intact on edit.
  const hasCustomTransport = device?.transport.type === "custom";

  const { handleSubmit, itemProps, values, setValidationError } = useForm<DeviceFormValues>({
    async onSubmit(form) {
      const selected = portOptions.find((option) => option.value === form.port);
      if (selected === undefined) {
        // A stale selection (the port vanished between render and submit) is treated the same as
        // an empty one, since Required only catches the empty string.
        setValidationError("port", "Choose a port");
        return;
      }

      let transport: TransportProfile;
      try {
        transport = buildTransport(form.transportType as TransportType, form.mmcDeviceId, device?.transport);
      } catch (error) {
        await showFailureToast(error, { title: "Invalid transport" });
        return;
      }

      const next: Device = {
        id: device?.id ?? crypto.randomUUID(),
        name: form.name.trim(),
        port: { uniqueId: Number(form.port), displayName: selected.displayName },
        channel: Number(form.channel),
        programBase: Number(form.programBase) === 1 ? 1 : 0,
        bankSelect: form.bankSelect as Device["bankSelect"],
        transport,
      };

      try {
        // An edit that would leave saved macros unsendable (transport set to none, a program or bank
        // the new settings can't reach) is refused, naming the macros, rather than saved.
        const broken = macrosBrokenByDevice(next, await loadStore());
        if (broken.length > 0) {
          const names = broken.map(({ preset }) => `"${preset.name}"`).join(", ");
          await showToast({
            style: Toast.Style.Failure,
            title: `Would break ${broken.length === 1 ? "a macro" : `${broken.length} macros`}`,
            message: `${names}. ${broken[0].preset.name}: ${broken[0].error}. Edit or delete those steps first.`,
          });
          return;
        }
        await upsertDevice(next);
      } catch (error) {
        await showFailureToast(error, { title: "Could not save device" });
        return;
      }

      onSaved?.();
      pop();
    },
    initialValues: {
      name: device?.name ?? "",
      port: device ? String(device.port.uniqueId) : "",
      channel: String(device?.channel ?? 1),
      programBase: String(device?.programBase ?? 0),
      bankSelect: device?.bankSelect ?? "none",
      transportType: device?.transport.type ?? "none",
      mmcDeviceId: device?.transport.type === "mmc" ? String(device.transport.deviceId) : "127",
    },
    validation: {
      name: (value) => nameError(value, "device"),
      port: FormValidation.Required,
      // Only an MMC transport uses this field; for any other transport it must not block submit.
      mmcDeviceId: (value) => {
        if (values.transportType !== "mmc") {
          return undefined;
        }
        const id = Number(value);
        if (!value || !Number.isInteger(id) || id < 0 || id > 127) {
          return "MMC device id must be 0-127";
        }
        return undefined;
      },
    },
  });

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={device ? "Save Device" : "Add Device"} onSubmit={handleSubmit} icon={Icon.Check} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.name} title="Name" placeholder="Microcosm" />
      <Form.Dropdown {...itemProps.port} title="Port">
        <Form.Dropdown.Item value="" title="Choose a port…" />
        {portOptions.map((option) => (
          <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown {...itemProps.channel} title="Channel">
        {Array.from({ length: 16 }, (_, i) => String(i + 1)).map((value) => (
          <Form.Dropdown.Item key={value} value={value} title={value} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        {...itemProps.programBase}
        title="Program Base"
        info="The number the hardware shows for its first program."
      >
        <Form.Dropdown.Item value="0" title="0" />
        <Form.Dropdown.Item value="1" title="1" />
      </Form.Dropdown>
      <Form.Dropdown {...itemProps.bankSelect} title="Bank Select">
        {BANK_SELECTS.map((option) => (
          <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
        ))}
      </Form.Dropdown>
      <Form.Separator />
      <Form.Dropdown {...itemProps.transportType} title="Transport">
        <Form.Dropdown.Item value="none" title="None" />
        <Form.Dropdown.Item value="realtime" title="Realtime (Start, Stop, Continue)" />
        <Form.Dropdown.Item value="mmc" title="MMC (Play, Stop, Record)" />
        {hasCustomTransport && <Form.Dropdown.Item value="custom" title="Custom (from import)" />}
      </Form.Dropdown>
      {values.transportType === "realtime" && (
        <Form.Description
          title=" "
          text="Realtime transport has no channel, so it reaches everything on this port. It has no Record action."
        />
      )}
      {values.transportType === "mmc" && (
        <Form.TextField
          {...itemProps.mmcDeviceId}
          title="MMC Device ID"
          info="0-127. 127 addresses all devices. MMC has no Continue action."
          placeholder="0-127"
        />
      )}
      {values.transportType === "custom" && (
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
