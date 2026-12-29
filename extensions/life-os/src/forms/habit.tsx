import { Action, ActionPanel, Form } from "@raycast/api";
import { useState } from "react";
import { Zone, localDay } from "../api";
import { LifeAreaField } from "../life-area-field";
import { SITE } from "../places";
import { send } from "../send";
import { FormProps, NotesField, WhatField, oneLine } from "./what-field";

export function HabitForm(props: FormProps) {
  const [name, setName] = useState(oneLine(props.words));
  const [zone, setZone] = useState<Zone>("growth");
  const [lifeArea, setLifeArea] = useState("");
  const [notes, setNotes] = useState(props.notes);
  const [error, setError] = useState<string | undefined>();
  const [sending, setSending] = useState(false);

  async function add() {
    if (sending) return;
    const words = name.trim();
    if (!words) {
      setError("Give the habit a name");
      return;
    }
    setSending(true);
    const added = await send(
      { action: "habit", name: words, zone, date: localDay(), lifeArea: lifeArea || undefined, notes },
      "Adding habit…",
      `Added "${words}" to your habits`,
    );
    if (!added) setSending(false);
  }

  return (
    <Form
      isLoading={sending}
      navigationTitle="Add Habit"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Habit" onSubmit={add} />
          <Action.OpenInBrowser title="Open Compound Effect Habits" url={`${SITE}/habits`} />
        </ActionPanel>
      }
    >
      <WhatField value="habit" words={name} notes={notes} busy={sending} onSwitch={props.onSwitch} />
      <Form.TextField
        id="title"
        title="Title"
        placeholder="When I walk through a doorway, I correct my posture"
        value={name}
        error={error}
        autoFocus
        onChange={(value) => {
          setName(value);
          if (error) setError(undefined);
        }}
      />
      <NotesField value={notes} onChange={setNotes} />
      <Form.Dropdown id="zone" title="Zone" value={zone} onChange={(value) => setZone(value as Zone)}>
        <Form.Dropdown.Item value="comfort" icon="🛋️" title="Comfort zone" />
        <Form.Dropdown.Item value="growth" icon="🚀" title="Growth zone" />
        <Form.Dropdown.Item value="future" icon="🏔️" title="Future self zone" />
      </Form.Dropdown>
      <LifeAreaField value={lifeArea} onChange={setLifeArea} />
      <Form.Description text="Press ⌘ Return to add it to Compound Effect Habits." />
    </Form>
  );
}
