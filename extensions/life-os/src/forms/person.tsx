import { Action, ActionPanel, Form } from "@raycast/api";
import { useState } from "react";
import { LifeAreaField } from "../life-area-field";
import { PEOPLE_CADENCES, PERSON_TAGS, SITE } from "../places";
import { send } from "../send";
import { FormProps, NotesField, WhatField, oneLine } from "./what-field";

export function PersonForm(props: FormProps) {
  const [name, setName] = useState(oneLine(props.words));
  const [cadence, setCadence] = useState("Monthly");
  const [lifeArea, setLifeArea] = useState("professional-world");
  const [tags, setTags] = useState<string[]>([]);
  const [notes, setNotes] = useState(props.notes);
  const [error, setError] = useState<string | undefined>();
  const [sending, setSending] = useState(false);

  async function add() {
    if (sending) return;
    const words = name.trim();
    if (!words) {
      setError("Add their name");
      return;
    }
    setSending(true);
    const added = await send(
      { action: "person", name: words, cadence, lifeArea: lifeArea || undefined, tags, notes },
      "Adding person…",
      `Added ${words} to My People`,
    );
    if (!added) setSending(false);
  }

  return (
    <Form
      isLoading={sending}
      navigationTitle="Add Person"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Person" onSubmit={add} />
          <Action.OpenInBrowser title="Open My People" url={`${SITE}/mypeople`} />
        </ActionPanel>
      }
    >
      <WhatField value="person" words={name} notes={notes} busy={sending} onSwitch={props.onSwitch} />
      <Form.TextField
        id="title"
        title="Name"
        placeholder="First and last name"
        value={name}
        error={error}
        autoFocus
        onChange={(value) => {
          setName(value);
          if (error) setError(undefined);
        }}
      />
      <Form.TagPicker id="tags" title="Who They Are" placeholder="Pick as many as fit" value={tags} onChange={setTags}>
        {PERSON_TAGS.map((tag) => (
          <Form.TagPicker.Item key={tag.id} value={tag.id} icon={tag.icon} title={tag.title} />
        ))}
      </Form.TagPicker>
      <LifeAreaField value={lifeArea} onChange={setLifeArea} />
      <NotesField value={notes} onChange={setNotes} />
      <Form.Dropdown id="cadence" title="Stay in Touch" value={cadence} onChange={setCadence}>
        {PEOPLE_CADENCES.map((value) => (
          <Form.Dropdown.Item key={value} value={value} title={value} />
        ))}
      </Form.Dropdown>
      <Form.Description text="Press ⌘ Return to add them to My People." />
    </Form>
  );
}
