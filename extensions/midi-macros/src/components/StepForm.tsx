import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { parseHex } from "../core/encoding";
import { describe } from "../core/errors";
import { describeTransportAction, parseDataByte, parseWholeNumber, resolveDeviceId } from "../core/forms";
import type { ChannelMessage, Step, TransportAction } from "../core/model";
import { loadDevices } from "../storage";

type StepType = Step["type"];
type MessageType = ChannelMessage["type"];

const STEP_TYPES: { value: StepType; title: string }[] = [
  { value: "message", title: "Message" },
  { value: "transport", title: "Transport" },
  { value: "raw", title: "Raw / SysEx" },
  { value: "wait", title: "Wait" },
];

const MESSAGE_TYPES: { value: MessageType; title: string }[] = [
  { value: "cc", title: "Control Change (CC)" },
  { value: "note", title: "Note" },
  { value: "program", title: "Program Change" },
];

const TRANSPORT_ACTIONS: TransportAction[] = ["play", "stop", "continue", "record"];

/**
 * Edits ONE step of a macro, pushed from Create Macro. A single type dropdown drives
 * which fields matter; all fields stay mounted (Raycast forms cannot cleanly unmount mid-render) and
 * the irrelevant ones are simply ignored when the step is built on submit. Devices are loaded here
 * rather than passed in: a pushed view keeps the props it was pushed with, so a list handed down
 * while the caller was still loading would stay empty. The shared `loadDevices` cache makes this
 * instant once any view has loaded them. `onSubmit` appends (or replaces) the step; `step` prefills
 * the fields when editing an existing step.
 *
 * Hex is never parsed here — the `raw` branch hands the string to core `parseHex`, so the UI and the
 * send path agree on exactly what counts as a valid message.
 */
export function StepForm({ onSubmit, step }: { onSubmit: (step: Step) => void; step?: Step }) {
  const { pop } = useNavigation();
  const { data: devices = [], isLoading } = useCachedPromise(loadDevices);

  const [type, setType] = useState<StepType>(step?.type ?? "message");

  // A step always targets some device except `wait`. `devices` may still be loading when this form
  // is pushed, so the stored selection is resolved on every render: until the user picks a device
  // that exists, the first available one is used and the dropdown is never empty-valued.
  const [selectedDeviceId, setDeviceId] = useState(step && step.type !== "wait" ? step.deviceId : "");
  const deviceId = resolveDeviceId(selectedDeviceId, devices);

  const messageStep = step?.type === "message" ? step.message : undefined;
  const [messageType, setMessageType] = useState<MessageType>(messageStep?.type ?? "cc");

  const [controller, setController] = useState(messageStep?.type === "cc" ? String(messageStep.controller) : "0");
  const [ccValue, setCcValue] = useState(messageStep?.type === "cc" ? String(messageStep.value) : "0");
  const [note, setNote] = useState(messageStep?.type === "note" ? String(messageStep.note) : "60");
  const [velocity, setVelocity] = useState(messageStep?.type === "note" ? String(messageStep.velocity) : "100");
  const [durationMs, setDurationMs] = useState(messageStep?.type === "note" ? String(messageStep.durationMs) : "500");
  const [program, setProgram] = useState(messageStep?.type === "program" ? String(messageStep.program) : "0");
  const [bank, setBank] = useState(
    messageStep?.type === "program" && messageStep.bank !== undefined ? String(messageStep.bank) : "",
  );

  const [action, setAction] = useState<TransportAction>(step?.type === "transport" ? step.action : "play");
  const [hex, setHex] = useState(step?.type === "raw" ? step.hex : "");
  const [ms, setMs] = useState(step?.type === "wait" ? String(step.ms) : "0");

  const [error, setError] = useState<string>();

  async function handleSubmit() {
    let built: Step;
    try {
      built = buildStep();
    } catch (caught) {
      setError(describe(caught));
      await showFailureToast(caught, { title: "Invalid step" });
      return;
    }

    onSubmit(built);
    pop();
  }

  // Throws a human-readable error on any invalid field, matching core's validation vocabulary.
  function buildStep(): Step {
    switch (type) {
      case "message":
        requireDevice(deviceId);
        return { type: "message", deviceId, message: buildMessage() };
      case "transport":
        requireDevice(deviceId);
        return { type: "transport", deviceId, action };
      case "raw": {
        requireDevice(deviceId);
        // Validate by parsing; parseHex throws on anything that is not one complete MIDI message.
        parseHex(hex);
        return { type: "raw", deviceId, hex: hex.trim() };
      }
      case "wait":
        return { type: "wait", ms: parseWholeNumber(ms, "Wait", 0) };
    }
  }

  function buildMessage(): ChannelMessage {
    switch (messageType) {
      case "cc":
        return {
          type: "cc",
          controller: parseDataByte(controller, "Controller"),
          value: parseDataByte(ccValue, "Value"),
        };
      case "note":
        return {
          type: "note",
          note: parseDataByte(note, "Note"),
          velocity: parseDataByte(velocity, "Velocity"),
          durationMs: parseWholeNumber(durationMs, "Duration", 0),
        };
      case "program": {
        const trimmedBank = bank.trim();
        return {
          type: "program",
          program: parseWholeNumber(program, "Program", 0),
          bank: trimmedBank === "" ? undefined : parseWholeNumber(trimmedBank, "Bank", 0),
        };
      }
    }
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={step ? "Save Step" : "Add Step"} icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="type"
        title="Step Type"
        value={type}
        onChange={(value) => {
          setType(value as StepType);
          if (error) setError(undefined);
        }}
      >
        {STEP_TYPES.map((option) => (
          <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
        ))}
      </Form.Dropdown>

      {type !== "wait" && (
        <Form.Dropdown id="device" title="Device" value={deviceId} onChange={setDeviceId}>
          {devices.length === 0 && <Form.Dropdown.Item value="" title="No devices — add one first" />}
          {devices.map((device) => (
            <Form.Dropdown.Item key={device.id} value={device.id} title={device.name} />
          ))}
        </Form.Dropdown>
      )}

      {type === "message" && (
        <Form.Dropdown
          id="messageType"
          title="Message"
          value={messageType}
          onChange={(value) => setMessageType(value as MessageType)}
        >
          {MESSAGE_TYPES.map((option) => (
            <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
          ))}
        </Form.Dropdown>
      )}

      {type === "message" && messageType === "cc" && (
        <>
          <Form.TextField id="controller" title="Controller" info="0-127" value={controller} onChange={setController} />
          <Form.TextField id="ccValue" title="Value" info="0-127" value={ccValue} onChange={setCcValue} />
        </>
      )}

      {type === "message" && messageType === "note" && (
        <>
          <Form.TextField id="note" title="Note" info="0-127" value={note} onChange={setNote} />
          <Form.TextField id="velocity" title="Velocity" info="0-127" value={velocity} onChange={setVelocity} />
          <Form.TextField
            id="durationMs"
            title="Duration (ms)"
            info="How long the note is held before its Note Off."
            value={durationMs}
            onChange={setDurationMs}
          />
        </>
      )}

      {type === "message" && messageType === "program" && (
        <>
          <Form.TextField id="program" title="Program" value={program} onChange={setProgram} />
          <Form.TextField
            id="bank"
            title="Bank"
            info="Optional. Leave blank to keep the device on its current bank."
            value={bank}
            onChange={setBank}
          />
        </>
      )}

      {type === "transport" && (
        <Form.Dropdown
          id="action"
          title="Action"
          value={action}
          onChange={(value) => setAction(value as TransportAction)}
        >
          {TRANSPORT_ACTIONS.map((value) => (
            <Form.Dropdown.Item key={value} value={value} title={describeTransportAction(value)} />
          ))}
        </Form.Dropdown>
      )}

      {type === "raw" && (
        <Form.TextField
          id="hex"
          title="Hex"
          info="One complete MIDI message, e.g. C0 04. SysEx must start F0 and end F7."
          placeholder="F0 7E 7F 06 01 F7"
          value={hex}
          error={error}
          onChange={(value) => {
            setHex(value);
            if (error) setError(undefined);
          }}
        />
      )}

      {type === "wait" && (
        <Form.TextField
          id="ms"
          title="Milliseconds"
          info="How long to pause before the next step."
          value={ms}
          error={error}
          onChange={(value) => {
            setMs(value);
            if (error) setError(undefined);
          }}
        />
      )}
    </Form>
  );
}

function requireDevice(deviceId: string): void {
  if (deviceId.trim() === "") {
    throw new Error("Choose a device");
  }
}
