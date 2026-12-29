import { Action, ActionPanel, Form } from "@raycast/api";
import { useState } from "react";
import { When, World, localDay } from "../api";
import { LifeAreaField } from "../life-area-field";
import { SITE } from "../places";
import { send } from "../send";
import { FormProps, NotesField, WhatField, oneLine } from "./what-field";

const WHENS: { value: When; icon: string; title: string }[] = [
  { value: "this_quarter", icon: "🎯", title: "This quarter" },
  { value: "next_quarter", icon: "⏯️", title: "Next quarter" },
  { value: "this_year", icon: "🗓️", title: "Later this year" },
  { value: "next_year", icon: "⏩", title: "Next year" },
  { value: "three_years", icon: "🌅", title: "Next three years" },
];

export function BigRockForm(props: FormProps) {
  const [title, setTitle] = useState(oneLine(props.words));
  const [world, setWorld] = useState<World>("professional");
  const [when, setWhen] = useState<When>("this_quarter");
  const [lifeArea, setLifeArea] = useState("");
  const [notes, setNotes] = useState(props.notes);
  const [error, setError] = useState<string | undefined>();
  const [sending, setSending] = useState(false);

  async function add() {
    if (sending) return;
    const name = title.trim();
    if (!name) {
      setError("Give the Big Rock a name");
      return;
    }
    setSending(true);
    const shelf = WHENS.find((item) => item.value === when)?.title ?? "";
    const added = await send(
      { action: "big_rock", title: name, world, when, date: localDay(), lifeArea: lifeArea || undefined, notes },
      "Adding Big Rock…",
      `Added "${name}" · ${shelf}`,
    );
    if (!added) setSending(false);
  }

  return (
    <Form
      isLoading={sending}
      navigationTitle="Add Big Rock"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Big Rock" onSubmit={add} />
          <Action.OpenInBrowser title="Open Priority Map" url={`${SITE}/prioritymap`} />
        </ActionPanel>
      }
    >
      <WhatField value="big_rock" words={title} notes={notes} busy={sending} onSwitch={props.onSwitch} />
      <Form.TextField
        id="title"
        title="Title"
        placeholder="Finish my book proposal and send it to my agent"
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
        id="world"
        title="Personal or professional world?"
        value={world}
        onChange={(value) => setWorld(value as World)}
      >
        <Form.Dropdown.Item value="professional" icon="🌎" title="Professional world" />
        <Form.Dropdown.Item value="personal" icon="🌍" title="Personal world" />
      </Form.Dropdown>
      <Form.Dropdown id="when" title="When" value={when} onChange={(value) => setWhen(value as When)}>
        {WHENS.map((item) => (
          <Form.Dropdown.Item key={item.value} value={item.value} icon={item.icon} title={item.title} />
        ))}
      </Form.Dropdown>
      <LifeAreaField value={lifeArea} onChange={setLifeArea} />
      <Form.Description text="Press ⌘ Return to add it to your Priority Map." />
    </Form>
  );
}
