import { Action, ActionPanel, Form } from "@raycast/api";
import { useState } from "react";
import { CADENCE_WORDS, Cadence } from "../api";
import { SITE, SOP_AREAS } from "../places";
import { send } from "../send";
import { FormProps, NotesField, WhatField, oneLine } from "./what-field";

type Kind = "time" | "trigger";

export function SopForm(props: FormProps) {
  const [kind, setKind] = useState<Kind>("time");
  // The SOP's name, or the "when" of a trigger-based one: the same words, so switching kind keeps them.
  const [title, setTitle] = useState(oneLine(props.words));
  const [doThis, setDoThis] = useState("");
  const [cadence, setCadence] = useState<Cadence>("weekly");
  const [area, setArea] = useState("");
  const [notes, setNotes] = useState(props.notes);
  const [error, setError] = useState<string | undefined>();
  const [sending, setSending] = useState(false);

  async function add() {
    if (sending) return;
    const words = title.trim();
    if (!words) {
      setError(kind === "time" ? "Give the SOP a name" : "Say when it happens");
      return;
    }
    setSending(true);
    const added = await send(
      kind === "time"
        ? { action: "sop", kind, title: words, cadence, notes }
        : { action: "sop", kind, trigger: words, title: doThis, area: area || undefined, notes },
      "Adding SOP…",
      kind === "time" ? `Added "${words}" · ${CADENCE_WORDS[cadence]}` : `Added "${words}"`,
    );
    if (!added) setSending(false);
  }

  return (
    <Form
      isLoading={sending}
      navigationTitle="Add SOP"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add SOP" onSubmit={add} />
          <Action.OpenInBrowser title="Open EA OS" url={`${SITE}/delegation`} />
        </ActionPanel>
      }
    >
      <WhatField value="sop" words={title} notes={notes} busy={sending} onSwitch={props.onSwitch} />
      <Form.Dropdown
        id="kind"
        title="Kind"
        value={kind}
        onChange={(value) => {
          setKind(value as Kind);
          setError(undefined);
        }}
      >
        <Form.Dropdown.Item value="time" icon="⏰" title="Time-based: it happens on a schedule" />
        <Form.Dropdown.Item value="trigger" icon="⚡" title="Trigger-based: when X happens, do Y" />
      </Form.Dropdown>
      {kind === "time" ? (
        <>
          <Form.TextField
            id="title"
            title="Title"
            placeholder="Prep everything needed for my calls next week"
            value={title}
            error={error}
            autoFocus
            onChange={(value) => {
              setTitle(value);
              if (error) setError(undefined);
            }}
          />
          <NotesField value={notes} onChange={setNotes} />
          <Form.Dropdown
            id="cadence"
            title="How Often"
            value={cadence}
            onChange={(value) => setCadence(value as Cadence)}
          >
            {(Object.keys(CADENCE_WORDS) as Cadence[]).map((value) => (
              <Form.Dropdown.Item key={value} value={value} title={CADENCE_WORDS[value]} />
            ))}
          </Form.Dropdown>
        </>
      ) : (
        <>
          <Form.TextField
            id="trigger"
            title="When"
            placeholder="My flight is delayed by more than an hour"
            value={title}
            error={error}
            autoFocus
            onChange={(value) => {
              setTitle(value);
              if (error) setError(undefined);
            }}
          />
          <Form.TextField
            id="doThis"
            title="Do This"
            placeholder="Book the next available flight and text me the new time"
            value={doThis}
            onChange={setDoThis}
          />
          <NotesField value={notes} onChange={setNotes} />
          <Form.Dropdown id="area" title="Area" value={area} onChange={setArea}>
            <Form.Dropdown.Item value="" title="No area yet" />
            {SOP_AREAS.map((item) => (
              <Form.Dropdown.Item key={item.title} value={item.title} icon={item.icon} title={item.title} />
            ))}
          </Form.Dropdown>
        </>
      )}
      <Form.Description text="Press ⌘ Return to add it to your EA's SOP library." />
    </Form>
  );
}
