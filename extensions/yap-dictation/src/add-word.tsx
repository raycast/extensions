import { Action, ActionPanel, Form, Icon, popToRoot, showToast, Toast, useNavigation } from "@raycast/api";
import { useState } from "react";
import { addCustomWord, activeYapFolder, GetYapAction, showYapMissing, WORDS_SAVED, type YapFolder } from "./yap";

type FormValues = {
  word: string;
  heard: string;
};

type Props = {
  folder?: YapFolder;
  onAdded?: () => void;
};

export default function Command(props?: Props) {
  const [error, setError] = useState<{ field: keyof FormValues; message?: string }>();
  const { pop } = useNavigation();
  const [folder] = useState(() => props?.folder ?? activeYapFolder());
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

    const result = addCustomWord(folder, values.word, heardList);
    if (result.status === "invalid") {
      setError({ field: result.field ?? "word", message: result.message });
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
      message: WORDS_SAVED,
    });
    await finish();
  }

  return (
    <Form
      navigationTitle={onAdded && folder ? `Add Custom Word (${folder.label})` : undefined}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add to Yap Words" icon={Icon.Plus} onSubmit={handleSubmit} />
          <GetYapAction />
        </ActionPanel>
      }
    >
      {!folder ? (
        <Form.Description
          title="Yap Required"
          text="Install Yap for Mac (Direct, Mac App Store, or Setapp) first so Words can be saved locally."
        />
      ) : !onAdded ? (
        <Form.Description title="Edition" text={folder.label} />
      ) : null}
      <Form.TextField
        id="word"
        title="Word or Phrase"
        placeholder="e.g. Parakeet, SupabaseClient, Dr. Kowalczyk"
        error={error?.field === "word" ? error.message : undefined}
        onChange={() => {
          if (error?.field === "word") setError(undefined);
        }}
        info="Names, codebase symbols, acronyms, or domain terms you want Yap to spell accurately offline."
      />
      <Form.TextField
        id="heard"
        title="Misheard As (Optional)"
        placeholder="e.g. para keet, super base client"
        error={error?.field === "heard" ? error.message : undefined}
        onChange={() => {
          if (error?.field === "heard") setError(undefined);
        }}
        info="Separate the spellings Yap sometimes hears with commas. Leave blank to add just the word."
      />
    </Form>
  );
}
