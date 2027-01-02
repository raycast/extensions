import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Keyboard,
  LaunchProps,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { captureActions } from "./capture-options";
import {
  readPreset,
  PresetState,
  Preset,
  presetCommands,
  presetRequest,
  setPreset,
  Slot,
  slots,
} from "./presets";
import { showFailure } from "./shotbolt";

type FormValues = Omit<Preset, "path"> & { image?: string[] };

function PresetForm({
  slot,
  preset,
  navigationTitle,
  onChange,
}: {
  slot: Slot;
  preset?: Preset;
  navigationTitle?: string;
  onChange?: (preset: Preset) => void;
}) {
  const [command, setCommand] = useState<Preset["command"]>(
    preset?.command || "area",
  );
  const [startingImage, setStartingImage] = useState(
    preset?.path ? [preset.path] : [],
  );
  const { pop } = useNavigation();
  const isCapture =
    command === "area" ||
    command === "window" ||
    command === "fullscreen" ||
    command === "previous-area";

  async function save(values: FormValues) {
    const label = values.label.trim();
    if (!label) {
      await showFailure("Label is required", "Give this preset a name.");
      return;
    }
    try {
      const next: Preset = { label, command };
      if (isCapture) next.action = values.action;
      if (command === "timer") {
        next.mode = values.mode;
        next.seconds = values.seconds;
      }
      if (command === "scrolling") next.direction = values.direction;
      if (command === "workflow") {
        next.workflow = values.workflow?.trim();
        next.source = values.source;
      }
      if (command === "pin-file") next.path = startingImage[0];
      presetRequest(next);
      await setPreset(slot, next);
      onChange?.(next);
      await showToast({ style: Toast.Style.Success, title: "Preset saved" });
      pop();
    } catch (error) {
      await showFailure("Could not save preset", error);
    }
  }

  return (
    <Form
      navigationTitle={navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Preset" onSubmit={save} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="label"
        title="Label"
        defaultValue={preset?.label}
        placeholder="Area to Clipboard"
      />
      <Form.Dropdown
        id="command"
        title="Command"
        value={command}
        onChange={(value) => setCommand(value as Preset["command"])}
      >
        {Object.entries(presetCommands).map(([value, title]) => (
          <Form.Dropdown.Item key={value} value={value} title={title} />
        ))}
      </Form.Dropdown>
      {isCapture && (
        <Form.Dropdown
          id="action"
          title="After Capture"
          defaultValue={preset?.action || ""}
        >
          <Form.Dropdown.Item value="" title="Shotbolt Default" />
          {captureActions.map((action) => (
            <Form.Dropdown.Item
              key={action}
              value={action}
              title={action[0].toUpperCase() + action.slice(1)}
            />
          ))}
        </Form.Dropdown>
      )}
      {command === "timer" && (
        <>
          <Form.Dropdown
            id="mode"
            title="Capture"
            defaultValue={preset?.mode || "area"}
          >
            <Form.Dropdown.Item value="area" title="Area" />
            <Form.Dropdown.Item value="window" title="Window" />
            <Form.Dropdown.Item value="fullscreen" title="Fullscreen" />
          </Form.Dropdown>
          <Form.Dropdown
            id="seconds"
            title="Delay"
            defaultValue={preset?.seconds || ""}
          >
            <Form.Dropdown.Item value="" title="Shotbolt Default" />
            {["3", "5", "10"].map((seconds) => (
              <Form.Dropdown.Item
                key={seconds}
                value={seconds}
                title={`${seconds} Seconds`}
              />
            ))}
          </Form.Dropdown>
        </>
      )}
      {command === "scrolling" && (
        <Form.Dropdown
          id="direction"
          title="Direction"
          defaultValue={preset?.direction || ""}
        >
          <Form.Dropdown.Item value="" title="Shotbolt Default" />
          <Form.Dropdown.Item value="up" title="Up" />
          <Form.Dropdown.Item value="down" title="Down" />
        </Form.Dropdown>
      )}
      {command === "workflow" && (
        <>
          <Form.TextField
            id="workflow"
            title="Workflow Name"
            defaultValue={preset?.workflow}
            placeholder="As shown in Shotbolt"
          />
          <Form.Dropdown
            id="source"
            title="Input"
            defaultValue={preset?.source || ""}
          >
            <Form.Dropdown.Item value="" title="New Capture" />
            <Form.Dropdown.Item value="clipboard" title="Clipboard" />
            <Form.Dropdown.Item value="latest" title="Latest Screenshot" />
          </Form.Dropdown>
        </>
      )}
      {command === "pin-file" && (
        <Form.FilePicker
          id="image"
          title="Starting Location"
          info="Optional. Shotbolt opens its picker in this file’s folder, where you choose the image to pin."
          value={startingImage}
          onChange={setStartingImage}
          allowMultipleSelection={false}
        />
      )}
    </Form>
  );
}

export default function ConfigurePresets({
  launchContext,
}: LaunchProps<{ launchContext: { slot?: Slot } }>) {
  const [presets, setPresets] = useState<PresetState[]>();
  const slot = launchContext?.slot;

  useEffect(() => {
    void Promise.all(slots.map(readPreset)).then(setPresets);
  }, []);

  const current = slot && presets?.[slot - 1];
  if (slot && presets && typeof current !== "string")
    return <PresetForm slot={slot} preset={current} />;

  function update(slot: Slot, preset?: PresetState) {
    setPresets((entries) =>
      entries?.map((entry, index) => (index === slot - 1 ? preset : entry)),
    );
  }

  async function clear(slot: Slot, preset?: Preset) {
    if (
      !(await confirmAlert({
        title: preset
          ? `Clear “${preset.label}”?`
          : `Clear damaged preset ${slot}?`,
        primaryAction: {
          title: "Clear Preset",
          style: Alert.ActionStyle.Destructive,
        },
      }))
    )
      return;
    try {
      await setPreset(slot);
      update(slot);
    } catch (error) {
      await showFailure("Could not clear preset", error);
    }
  }

  return (
    <List
      isLoading={!presets}
      searchBarPlaceholder="Choose a preset to configure"
    >
      {presets &&
        slots.map((slot) => {
          const state = presets[slot - 1];
          if (state === "unavailable") {
            return (
              <List.Item
                key={slot}
                title={`Shotbolt Preset ${slot}`}
                subtitle="Could not read preset"
                actions={
                  <ActionPanel>
                    <Action
                      title="Retry"
                      onAction={async () =>
                        update(slot, await readPreset(slot))
                      }
                    />
                  </ActionPanel>
                }
              />
            );
          }
          const damaged = state === "invalid";
          const preset = damaged ? undefined : state;
          return (
            <List.Item
              key={slot}
              title={`Shotbolt Preset ${slot}`}
              subtitle={
                damaged
                  ? "Damaged preset · Set up again or clear"
                  : preset?.label || "Set Up"
              }
              accessories={
                preset ? [{ text: presetCommands[preset.command] }] : []
              }
              actions={
                <ActionPanel>
                  <Action.Push
                    title={preset ? "Edit Preset" : "Set up Preset"}
                    target={
                      <PresetForm
                        navigationTitle={`Shotbolt Preset ${slot}`}
                        slot={slot}
                        preset={preset}
                        onChange={(next) => update(slot, next)}
                      />
                    }
                  />
                  {(preset || damaged) && (
                    <Action.CopyToClipboard
                      title="Copy Preset Command"
                      content={`Shotbolt Preset ${slot}`}
                    />
                  )}
                  {(preset || damaged) && (
                    <Action
                      title="Clear Preset"
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      style={Action.Style.Destructive}
                      onAction={() => clear(slot, preset)}
                    />
                  )}
                </ActionPanel>
              }
            />
          );
        })}
    </List>
  );
}
