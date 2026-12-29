import { Action, ActionPanel, Form } from "@raycast/api";
import { useState } from "react";
import { localDay } from "../api";
import { LifeAreaField } from "../life-area-field";
import { SITE } from "../places";
import { send } from "../send";
import { FormProps, WhatField } from "./what-field";

export function EpiphanyForm(props: FormProps) {
  const [text, setText] = useState(props.words);
  const [lifeArea, setLifeArea] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [sending, setSending] = useState(false);

  async function add() {
    if (sending) return;
    if (!text.trim()) {
      setError("Write the epiphany first");
      return;
    }
    setSending(true);
    const added = await send(
      { action: "epiphany", text, date: localDay(), lifeArea: lifeArea || undefined },
      "Adding a star…",
      "A new star in your sky",
    );
    if (added) setText("");
    else setSending(false);
  }

  return (
    <Form
      enableDrafts
      isLoading={sending}
      navigationTitle="Add Epiphany"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Epiphany" onSubmit={add} />
          <Action.OpenInBrowser title="Open Zoom out" url={`${SITE}/zoomout`} />
        </ActionPanel>
      }
    >
      <WhatField value="epiphany" words={text} notes={props.notes} busy={sending} onSwitch={props.onSwitch} />
      <Form.TextArea
        id="text"
        placeholder="The thing you just realized"
        value={text}
        error={error}
        autoFocus
        onChange={(value) => {
          setText(value);
          if (error) setError(undefined);
        }}
      />
      <LifeAreaField value={lifeArea} onChange={setLifeArea} />
      <Form.Description text="Press ⌘ Return. It becomes a star in your Zoom Out sky." />
    </Form>
  );
}
