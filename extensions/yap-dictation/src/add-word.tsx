import { Action, ActionPanel, Form, Icon, popToRoot, showToast, Toast, useNavigation } from "@raycast/api";
import { useState } from "react";
import { addCustomWord, activeYapDir, GetYapAction, showYapMissing } from "./yap";

type FormValues = {
  word: string;
  heard: string;
};

type Props = {
  onAdded?: () => void;
};

export default function Command(props?: Props) {
  const [wordError, setWordError] = useState<string | undefined>();
  const { pop } = useNavigation();
  const installed = activeYapDir() !== null;
  const onAdded = typeof props?.onAdded === "function" ? props.onAdded : undefined;

  async function finish() {
    if (onAdded) {
      onAdded();
      pop();
      return;
    }
    await popToRoot();
  }

  async function handleSubmit(values: FormValues) {
    const heardList = values.heard
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const result = addCustomWord(values.word, heardList);
    if (result.status === "invalid") {
      setWordError(result.message);
      return;
    }
    if (result.status === "missing_yap") {
      await showYapMissing("Yap is not installed on this Mac yet");
      return;
    }
    if (result.status === "error") {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not save custom word",
        message: result.message,
      });
      return;
    }
    if (result.status === "exists") {
      await showToast({
        style: Toast.Style.Success,
        title: `"${result.word}" is already in Yap Words`,
      });
      await finish();
      return;
    }
    await showToast({
      style: Toast.Style.Success,
      title:
        result.status === "updated" ? `Updated "${result.word}" in Yap Words` : `Added "${result.word}" to Yap Words`,
      message: "Saved locally on this Mac",
    });
    await finish();
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add to Yap Words" icon={Icon.Plus} onSubmit={handleSubmit} />
          <GetYapAction />
        </ActionPanel>
      }
    >
      {!installed ? (
        <Form.Description
          title="Yap Required"
          text="Install Yap for Mac (Direct, Mac App Store, or Setapp) first so Words can be saved locally."
        />
      ) : null}
      <Form.TextField
        id="word"
        title="Word or Phrase"
        placeholder="e.g. Parakeet, SupabaseClient, Dr. Kowalczyk"
        error={wordError}
        onChange={() => {
          if (wordError) setWordError(undefined);
        }}
        info="Names, codebase symbols, acronyms, or domain terms you want Yap to spell accurately offline."
      />
      <Form.TextField
        id="heard"
        title="Misheard As (Optional)"
        placeholder="e.g. para keet, super base client"
        info="Comma-separated spellings Yap sometimes hears instead. Leave blank to let Yap learn automatically."
      />
    </Form>
  );
}
