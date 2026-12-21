import { Action, ActionPanel, Form, Icon, Toast, getSelectedText, popToRoot, showToast } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect } from "react";
import { Flashcard, yapkin } from "./api";

type Values = { text: string; meaning: string; example: string };

export default function Command() {
  const { handleSubmit, itemProps, setValue, values } = useForm<Values>({
    async onSubmit(form) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Saving flashcard" });
      try {
        const result = await yapkin<{ created: boolean; card: Flashcard }>("/flashcards", {
          method: "POST",
          body: {
            text: form.text.trim(),
            meaning: form.meaning.trim(),
            ...(form.example.trim() ? { example: form.example.trim() } : {}),
          },
        });
        toast.style = Toast.Style.Success;
        toast.title = result.created ? "Saved to Yapkin" : "Already in your deck";
        toast.message = result.card.text;
        await popToRoot();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Couldn't save";
        toast.message = error instanceof Error ? error.message : String(error);
      }
    },
    validation: {
      text: (value) =>
        !value?.trim() ? "Add a word or phrase" : value.length > 80 ? "Keep it under 80 characters" : undefined,
      meaning: (value) =>
        !value?.trim() ? "Add a meaning" : value.length > 120 ? "Keep it under 120 characters" : undefined,
    },
    initialValues: { text: "", meaning: "", example: "" },
  });

  useEffect(() => {
    getSelectedText()
      .then((selected) => {
        const text = selected.trim();
        if (text && text.length <= 80) setValue("text", text);
      })
      .catch(() => undefined);
  }, []);

  async function suggestMeaning() {
    const text = values.text?.trim();
    if (!text) {
      await showToast({ style: Toast.Style.Failure, title: "Add a word or phrase first" });
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Finding a meaning" });
    try {
      const result = await yapkin<{ meaning?: string }>("/meanings", {
        method: "POST",
        body: { text, ...(values.example?.trim() ? { context: values.example.trim() } : {}) },
      });
      if (result.meaning) setValue("meaning", result.meaning);
      toast.style = Toast.Style.Success;
      toast.title = result.meaning ? "Meaning added" : "No meaning found";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't get a meaning";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Flashcard" icon={Icon.Plus} onSubmit={handleSubmit} />
          <Action
            title="Suggest Meaning"
            icon={Icon.Wand}
            shortcut={{ modifiers: ["cmd"], key: "m" }}
            onAction={suggestMeaning}
          />
          <Action.OpenInBrowser title="Open Yapkin" url="https://learn.yapkin.app" />
        </ActionPanel>
      }
    >
      <Form.TextField title="Word or Phrase" placeholder="¿Me trae la cuenta, por favor?" {...itemProps.text} />
      <Form.TextField title="Meaning" placeholder="Could you bring me the bill, please?" {...itemProps.meaning} />
      <Form.TextArea title="Example" placeholder="Optional sentence you found it in" {...itemProps.example} />
      <Form.Description text="Press ⌘M to suggest a meaning. Cards go to the course you're learning now." />
    </Form>
  );
}
