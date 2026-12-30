import {
  Action,
  ActionPanel,
  Form,
  Toast,
  openExtensionPreferences,
  popToRoot,
  showHUD,
  showToast,
} from "@raycast/api";
import { useState } from "react";
import { QuickAddError, localDay, quickAdd } from "../api";
import { FormProps, WhatField } from "./what-field";

export function MorningPagesForm(props: FormProps) {
  const [text, setText] = useState(props.words);
  const [error, setError] = useState<string | undefined>();
  const [sending, setSending] = useState(false);

  async function add() {
    if (sending) return;
    if (!text.trim()) {
      setError("Write something first");
      return;
    }
    setSending(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Adding to Morning Pages…" });
    try {
      await quickAdd({ action: "morning_page", text, date: localDay() });
      await toast.hide();
      setText("");
      await showHUD("Added to today's Morning Pages");
      await popToRoot({ clearSearchBar: true });
    } catch (caught) {
      // What was written stays in the form, so nothing is lost.
      const problem = caught instanceof QuickAddError ? caught : new QuickAddError("Something went wrong. Try again.");
      toast.style = Toast.Style.Failure;
      toast.title = "Not added yet";
      toast.message = problem.message;
      if (problem.keyProblem) {
        toast.primaryAction = { title: "Open Extension Settings", onAction: () => openExtensionPreferences() };
      }
      setSending(false);
    }
  }

  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

  return (
    <Form
      enableDrafts
      isLoading={sending}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add to Today's Morning Pages" onSubmit={add} />
          <Action.OpenInBrowser title="Open Morning Pages" url="https://createyourlifeos.com/morningpages" />
        </ActionPanel>
      }
    >
      <WhatField value="morning_page" words={text} notes={props.notes} busy={sending} onSwitch={props.onSwitch} />
      <Form.TextArea
        id="text"
        placeholder="Write what's on your mind…"
        value={text}
        error={error}
        autoFocus
        onChange={(value) => {
          setText(value);
          if (error) setError(undefined);
        }}
      />
      <Form.Description
        text={`This goes directly into your Morning Pages, timestamped today, ${today}. Press ⌘ Return to add it.`}
      />
    </Form>
  );
}
