import { Action, ActionPanel, Form, Icon } from "@raycast/api";
import { useState } from "react";
import type { EventName, Hook, Target } from "../lib/types.ts";
import { validateHookTarget } from "../lib/validate.ts";

const EVENTS: Array<{ value: EventName; title: string }> = [
  { value: "onStart", title: "Session Started (onStart)" },
  { value: "onPause", title: "Session Paused (onPause)" },
  { value: "onResume", title: "Session Resumed (onResume)" },
  { value: "onComplete", title: "Session Completed (onComplete)" },
  { value: "onCancel", title: "Session Canceled (onCancel)" },
  { value: "onBlock", title: "App or Site Blocked (onBlock)" },
];

type TargetKind = Target["kind"];

export function hookPayloadDescription(kind: TargetKind, event: EventName): string {
  if (kind === "deeplink") return "Opens the URL without event data.";
  const destination = kind === "extension" ? "launchContext.event" : "stdin";
  const resource = event === "onBlock" ? ', resource ("app" or "site")' : "";
  return `EventV1 JSON via ${destination}\nv, eventId, sessionId, rev, at, event, goal, elapsedMs, blockedCount${resource}`;
}

export type HookFormProps = {
  initial?: Hook;
  onSave: (hook: Omit<Hook, "id"> & { id?: string }) => Promise<void>;
};

export function HookForm({ initial, onSave }: HookFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [event, setEvent] = useState<EventName>(initial?.event ?? "onStart");
  const [enabled, setEnabled] = useState<boolean>(initial?.enabled ?? false);
  const [kind, setKind] = useState<TargetKind>(initial?.target.kind ?? "shortcut");

  const [extOwner, setExtOwner] = useState(
    initial?.target.kind === "extension" ? initial.target.ownerOrAuthorName : "",
  );
  const [extName, setExtName] = useState(initial?.target.kind === "extension" ? initial.target.extensionName : "");
  const [extCmd, setExtCmd] = useState(initial?.target.kind === "extension" ? initial.target.name : "");
  const [deeplinkUrl, setDeeplinkUrl] = useState(initial?.target.kind === "deeplink" ? initial.target.url : "");
  const [shortcutName, setShortcutName] = useState(initial?.target.kind === "shortcut" ? initial.target.name : "");
  const [scriptSource, setScriptSource] = useState(
    initial?.target.kind === "applescript" || initial?.target.kind === "shell" ? initial.target.source : "",
  );

  const [nameError, setNameError] = useState<string | undefined>();
  const [targetError, setTargetError] = useState<string | undefined>();

  const handleSubmit = async () => {
    setNameError(undefined);
    setTargetError(undefined);

    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > 120) {
      setNameError("Enter a hook name (1-120 characters).");
      return;
    }

    let rawTarget: Target;
    switch (kind) {
      case "extension":
        rawTarget = {
          kind: "extension",
          ownerOrAuthorName: extOwner.trim(),
          extensionName: extName.trim(),
          name: extCmd.trim(),
        };
        break;
      case "deeplink":
        rawTarget = { kind: "deeplink", url: deeplinkUrl.trim() };
        break;
      case "shortcut":
        rawTarget = { kind: "shortcut", name: shortcutName.trim() };
        break;
      case "applescript":
        rawTarget = { kind: "applescript", source: scriptSource };
        break;
      case "shell":
        rawTarget = { kind: "shell", source: scriptSource };
        break;
    }

    let validatedTarget: Target;
    try {
      validatedTarget = validateHookTarget(rawTarget);
    } catch (err) {
      setTargetError((err as Error).message);
      return;
    }

    await onSave({
      id: initial?.id,
      name: trimmedName,
      enabled,
      event,
      target: validatedTarget,
    });
  };

  return (
    <Form
      navigationTitle={initial ? `Edit Hook: ${initial.name}` : "Create Focus Hook"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={initial ? "Save Hook" : "Create Hook"} icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Hook Name"
        placeholder="Enable Do Not Disturb"
        value={name}
        error={nameError}
        onChange={(v) => {
          setName(v);
          setNameError(undefined);
        }}
      />

      <Form.Dropdown id="event" title="Event" value={event} onChange={(v) => setEvent(v as EventName)}>
        {EVENTS.map((item) => (
          <Form.Dropdown.Item key={item.value} value={item.value} title={item.title} />
        ))}
      </Form.Dropdown>

      <Form.Dropdown
        id="kind"
        title="Target Type"
        value={kind}
        onChange={(v) => {
          setKind(v as TargetKind);
          setTargetError(undefined);
        }}
      >
        <Form.Dropdown.Item value="shortcut" title="Apple Shortcut" />
        <Form.Dropdown.Item value="extension" title="Raycast Extension Command" />
        <Form.Dropdown.Item value="deeplink" title="Raycast Deeplink (raycast://)" />
        <Form.Dropdown.Item value="applescript" title="AppleScript" />
        <Form.Dropdown.Item value="shell" title="Shell Script (/bin/zsh)" />
      </Form.Dropdown>

      {kind === "extension" && (
        <>
          <Form.TextField
            id="extOwner"
            title="Extension Author / Owner"
            placeholder="raycast"
            value={extOwner}
            error={targetError}
            onChange={(v) => {
              setExtOwner(v);
              setTargetError(undefined);
            }}
          />
          <Form.TextField
            id="extName"
            title="Extension Name"
            placeholder="slack-status"
            value={extName}
            onChange={(v) => {
              setExtName(v);
              setTargetError(undefined);
            }}
          />
          <Form.TextField
            id="extCmd"
            title="Command Name"
            placeholder="set-status"
            value={extCmd}
            info="Deep Work Focus cannot target itself."
            onChange={(v) => {
              setExtCmd(v);
              setTargetError(undefined);
            }}
          />
        </>
      )}

      {kind === "deeplink" && (
        <Form.TextField
          id="deeplinkUrl"
          title="Raycast Deeplink"
          placeholder="raycast://extensions/author/extension/command"
          value={deeplinkUrl}
          error={targetError}
          info="Must begin with raycast:// and cannot target Deep Work Focus."
          onChange={(v) => {
            setDeeplinkUrl(v);
            setTargetError(undefined);
          }}
        />
      )}

      {kind === "shortcut" && (
        <Form.TextField
          id="shortcutName"
          title="Shortcut Name"
          placeholder="Start Focus Mode"
          value={shortcutName}
          error={targetError}
          info="Runs /usr/bin/shortcuts run <name> with event JSON on stdin (10s timeout)."
          onChange={(v) => {
            setShortcutName(v);
            setTargetError(undefined);
          }}
        />
      )}

      {(kind === "applescript" || kind === "shell") && (
        <Form.TextArea
          id="scriptSource"
          title={kind === "applescript" ? "AppleScript Source" : "Shell Script (/bin/zsh)"}
          placeholder={
            kind === "applescript"
              ? 'display notification "Focus updated"'
              : "cat >/dev/null # Event JSON is provided on stdin"
          }
          value={scriptSource}
          error={targetError}
          info="Runs locally with event JSON on stdin and a 10s timeout. Only enable scripts you trust."
          onChange={(v) => {
            setScriptSource(v);
            setTargetError(undefined);
          }}
        />
      )}

      <Form.Description title="Data Sent" text={hookPayloadDescription(kind, event)} />
      <Form.Checkbox id="enabled" label="Enable Hook" value={enabled} onChange={setEnabled} />
    </Form>
  );
}
