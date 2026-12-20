import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import { parseHex } from "../core/encoding";
import { describe } from "../core/errors";
import {
  describeTransportAction,
  deviceChoiceError,
  parseDataByte,
  parseWholeNumber,
  resolveDeviceId,
} from "../core/forms";
import type { ChannelMessage, Step, TransportAction } from "../core/model";
import { loadDevices } from "../storage";

type StepType = Step["type"];
type MessageType = ChannelMessage["type"];

interface StepFormValues {
  type: string;
  device: string;
  messageType: string;
  controller: string;
  ccValue: string;
  note: string;
  velocity: string;
  durationMs: string;
  program: string;
  bank: string;
  action: string;
  hex: string;
  ms: string;
}

/**
 * Runs a core parser purely for its throw-on-invalid behaviour, returning the human-readable error
 * string for a field validator (or undefined when the value parses). `active` gates the check: a
 * field that belongs to an inactive branch (e.g. the CC controller while editing a Note) must never
 * block submit, so an inactive field always validates.
 */
function validateWith(active: boolean, parse: () => void): string | undefined {
  if (!active) {
    return undefined;
  }
  try {
    parse();
    return undefined;
  } catch (caught) {
    return describe(caught);
  }
}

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
 * the fields when editing an existing step. The form closes only once `onSubmit` reports the step
 * was saved, so a failed save leaves the user's input in place.
 *
 * Hex is never parsed here — the `raw` branch hands the string to core `parseHex`, so the UI and the
 * send path agree on exactly what counts as a valid message.
 */
export function StepForm({ onSubmit, step }: { onSubmit: (step: Step) => Promise<boolean> | boolean; step?: Step }) {
  const { pop } = useNavigation();
  const { data: devices = [], isLoading } = useCachedPromise(loadDevices);

  const messageStep = step?.type === "message" ? step.message : undefined;

  const { handleSubmit, itemProps, values } = useForm<StepFormValues>({
    async onSubmit(form) {
      // Validation has already passed for every active field, so building the step here cannot throw
      // on a value the user can see. `resolveDeviceId` reproduces the old fallback: a new step
      // targets the first device until one is picked; an edited step keeps a deleted device visible.
      const deviceId = resolveDeviceId(form.device, devices, step === undefined);
      const built = buildStep(form, deviceId);
      if (await onSubmit(built)) {
        pop();
      }
    },
    // Number fields start empty on a new step, showing their placeholder, so there is no default to
    // delete before typing (a focused Raycast text field does not select its contents).
    initialValues: {
      type: step?.type ?? "message",
      // A step always targets some device except `wait`. `devices` may still be loading when this
      // form is pushed, so the stored selection is resolved on every render (see the dropdown's
      // value below) rather than frozen here. A present `step` prop means we are editing.
      device: step && step.type !== "wait" ? step.deviceId : "",
      messageType: messageStep?.type ?? "cc",
      controller: messageStep?.type === "cc" ? String(messageStep.controller) : "",
      ccValue: messageStep?.type === "cc" ? String(messageStep.value) : "",
      note: messageStep?.type === "note" ? String(messageStep.note) : "",
      velocity: messageStep?.type === "note" ? String(messageStep.velocity) : "",
      durationMs: messageStep?.type === "note" ? String(messageStep.durationMs) : "",
      program: messageStep?.type === "program" ? String(messageStep.program) : "",
      bank: messageStep?.type === "program" && messageStep.bank !== undefined ? String(messageStep.bank) : "",
      action: step?.type === "transport" ? step.action : "play",
      hex: step?.type === "raw" ? step.hex : "",
      ms: step?.type === "wait" ? String(step.ms) : "",
    },
    // Every validator gates on the current type/message type: a field in an inactive branch always
    // passes so a valid step in another branch is never rejected. Each active validator reuses the
    // exact core parser the step is built from, so the UI and the send path agree on what is valid.
    validation: {
      device: (value): string | undefined =>
        values.type === "wait" ? undefined : deviceChoiceError(value ?? "", devices, step === undefined),
      controller: (value): string | undefined =>
        validateWith(values.type === "message" && values.messageType === "cc", () =>
          parseDataByte(value ?? "", "Controller"),
        ),
      ccValue: (value): string | undefined =>
        validateWith(values.type === "message" && values.messageType === "cc", () =>
          parseDataByte(value ?? "", "Value"),
        ),
      note: (value): string | undefined =>
        validateWith(values.type === "message" && values.messageType === "note", () =>
          parseDataByte(value ?? "", "Note"),
        ),
      velocity: (value): string | undefined =>
        validateWith(values.type === "message" && values.messageType === "note", () =>
          parseDataByte(value ?? "", "Velocity"),
        ),
      durationMs: (value): string | undefined =>
        validateWith(values.type === "message" && values.messageType === "note", () =>
          parseWholeNumber(value ?? "", "Duration", 0),
        ),
      program: (value): string | undefined =>
        validateWith(values.type === "message" && values.messageType === "program", () =>
          parseWholeNumber(value ?? "", "Program", 0),
        ),
      bank: (value): string | undefined =>
        validateWith(values.type === "message" && values.messageType === "program" && (value ?? "").trim() !== "", () =>
          parseWholeNumber(value ?? "", "Bank", 0),
        ),
      hex: (value): string | undefined => validateWith(values.type === "raw", () => parseHex(value ?? "")),
      ms: (value): string | undefined =>
        validateWith(values.type === "wait", () => parseWholeNumber(value ?? "", "Wait", 0)),
    },
  });

  const selectedDeviceId = resolveDeviceId(values.device, devices, step === undefined);
  const missingDeviceId =
    selectedDeviceId !== "" && !devices.some((device) => device.id === selectedDeviceId) ? selectedDeviceId : undefined;

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={step ? "Save Step" : "Add Step"} icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown {...itemProps.type} title="Step Type">
        {STEP_TYPES.map((option) => (
          <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
        ))}
      </Form.Dropdown>

      {values.type !== "wait" && (
        <Form.Dropdown
          {...itemProps.device}
          title="Device"
          // Resolve on every render so the dropdown never sits on a value it cannot show while
          // devices are still loading, keeping the old fallback-to-first-device behaviour.
          value={selectedDeviceId}
        >
          {devices.length === 0 && <Form.Dropdown.Item value="" title="No devices — add one first" />}
          {/* An edited step whose device was deleted keeps its id, shown as missing until replaced. */}
          {missingDeviceId !== undefined && (
            <Form.Dropdown.Item value={missingDeviceId} title="Missing device — choose another" />
          )}
          {devices.map((device) => (
            <Form.Dropdown.Item key={device.id} value={device.id} title={device.name} />
          ))}
        </Form.Dropdown>
      )}

      {values.type === "message" && (
        <Form.Dropdown {...itemProps.messageType} title="Message">
          {MESSAGE_TYPES.map((option) => (
            <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />
          ))}
        </Form.Dropdown>
      )}

      {values.type === "message" && values.messageType === "cc" && (
        <>
          <Form.TextField {...itemProps.controller} title="Controller" info="0-127" placeholder="0-127" />
          <Form.TextField {...itemProps.ccValue} title="Value" info="0-127" placeholder="0-127" />
        </>
      )}

      {values.type === "message" && values.messageType === "note" && (
        <>
          <Form.TextField {...itemProps.note} title="Note" info="0-127. Middle C is 60." placeholder="e.g. 60" />
          <Form.TextField {...itemProps.velocity} title="Velocity" info="0-127" placeholder="e.g. 100" />
          <Form.TextField
            {...itemProps.durationMs}
            title="Duration (ms)"
            info="How long the note is held before its Note Off."
            placeholder="e.g. 500"
          />
        </>
      )}

      {values.type === "message" && values.messageType === "program" && (
        <>
          <Form.TextField {...itemProps.program} title="Program" placeholder="0-127" />
          <Form.TextField
            {...itemProps.bank}
            title="Bank"
            info="Optional. Leave blank to keep the device on its current bank."
            placeholder="e.g. 0"
          />
        </>
      )}

      {values.type === "transport" && (
        <Form.Dropdown {...itemProps.action} title="Action">
          {TRANSPORT_ACTIONS.map((value) => (
            <Form.Dropdown.Item key={value} value={value} title={describeTransportAction(value)} />
          ))}
        </Form.Dropdown>
      )}

      {values.type === "raw" && (
        <Form.TextField
          {...itemProps.hex}
          title="Hex"
          info="One complete MIDI message, e.g. C0 04. SysEx must start F0 and end F7."
          placeholder="F0 7E 7F 06 01 F7"
        />
      )}

      {values.type === "wait" && (
        <Form.TextField
          {...itemProps.ms}
          title="Milliseconds"
          info="How long to pause before the next step."
          placeholder="e.g. 500"
        />
      )}
    </Form>
  );
}

/** Builds the step from already-validated form values, so these parsers never throw here. */
function buildStep(form: StepFormValues, deviceId: string): Step {
  switch (form.type as StepType) {
    case "message":
      return { type: "message", deviceId, message: buildMessage(form) };
    case "transport":
      return { type: "transport", deviceId, action: form.action as TransportAction };
    case "raw":
      return { type: "raw", deviceId, hex: form.hex.trim() };
    case "wait":
      return { type: "wait", ms: parseWholeNumber(form.ms, "Wait", 0) };
  }
}

function buildMessage(form: StepFormValues): ChannelMessage {
  switch (form.messageType as MessageType) {
    case "cc":
      return {
        type: "cc",
        controller: parseDataByte(form.controller, "Controller"),
        value: parseDataByte(form.ccValue, "Value"),
      };
    case "note":
      return {
        type: "note",
        note: parseDataByte(form.note, "Note"),
        velocity: parseDataByte(form.velocity, "Velocity"),
        durationMs: parseWholeNumber(form.durationMs, "Duration", 0),
      };
    case "program": {
      const trimmedBank = form.bank.trim();
      return {
        type: "program",
        program: parseWholeNumber(form.program, "Program", 0),
        bank: trimmedBank === "" ? undefined : parseWholeNumber(trimmedBank, "Bank", 0),
      };
    }
  }
}
