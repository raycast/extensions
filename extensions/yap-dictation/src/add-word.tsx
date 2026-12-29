import { Action, ActionPanel, Form, Icon, popToRoot, showToast, Toast, useNavigation } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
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

  const { handleSubmit, itemProps, setValidationError } = useForm<FormValues>({
    async onSubmit(values) {
      const heardList = values.heard
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const result = addCustomWord(folder, values.word, heardList);
      if (result.status === "invalid") {
        setValidationError(result.field ?? "word", result.message);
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
    },
    validation: {
      word: FormValidation.Required,
    },
  });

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
        title="Word or Phrase"
        placeholder="e.g. Parakeet, SupabaseClient, Dr. Kowalczyk"
        info="Names, codebase symbols, acronyms, or domain terms you want Yap to spell accurately offline."
        {...itemProps.word}
      />
      <Form.TextField
        title="Misheard As (Optional)"
        placeholder="e.g. para keet, super base client"
        info="Separate the spellings Yap sometimes hears with commas. Leave blank to add just the word."
        {...itemProps.heard}
      />
    </Form>
  );
}
