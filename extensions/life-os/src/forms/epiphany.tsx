import { Action, ActionPanel, Form } from "@raycast/api";
import { useState } from "react";
import { localDay } from "../api";
import { EPIPHANY_KINDS, EpiphanyKind } from "../epiphany-kinds";
import { LifeAreaField } from "../life-area-field";
import { SITE } from "../places";
import { send } from "../send";
import { FormProps, WhatField } from "./what-field";

export function EpiphanyForm(props: FormProps) {
  const [text, setText] = useState(props.words);
  const [kind, setKind] = useState<EpiphanyKind>("epiphany");
  const [lifeArea, setLifeArea] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [sending, setSending] = useState(false);

  async function add() {
    if (sending) return;
    if (!text.trim()) {
      setError("Write something first");
      return;
    }
    setSending(true);
    const added = await send(
      { action: "epiphany", text, date: localDay(), kind, lifeArea: lifeArea || undefined },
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
        placeholder="What do you want to remember?"
        value={text}
        error={error}
        autoFocus
        onChange={(value) => {
          setText(value);
          if (error) setError(undefined);
        }}
      />
      <Form.Dropdown id="kind" title="What is it?" value={kind} onChange={(next) => setKind(next as EpiphanyKind)}>
        {EPIPHANY_KINDS.map((item) => (
          <Form.Dropdown.Item key={item.id} value={item.id} icon={item.icon} title={item.title} />
        ))}
      </Form.Dropdown>
      <Form.Description text={EPIPHANY_KINDS.find((item) => item.id === kind)?.about ?? ""} />
      <LifeAreaField value={lifeArea} onChange={setLifeArea} />
      <Form.Description text="Press ⌘ Return. It becomes a star in your Zoom Out sky." />
    </Form>
  );
}
