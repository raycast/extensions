import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Icon,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import { addTask, validLink } from "./client";
import { showCommand } from "./launch";

export default function AddDownload() {
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const { handleSubmit, itemProps, reset, setValidationError } = useForm<{
    url: string;
  }>({
    initialValues: { url: "" },
    validation: {
      url: (value) =>
        value && validLink(value)
          ? undefined
          : "Enter a web URL without credentials or a magnet link with a valid info hash.",
    },
    onSubmit: async ({ url }) => {
      if (sending.current) return false;
      sending.current = true;
      setBusy(true);
      let id: string;
      try {
        id = await addTask(getPreferenceValues<Preferences>(), url);
      } catch (error) {
        await showFailureToast(error, { title: "Could Not Confirm Download" });
        return false;
      } finally {
        sending.current = false;
        setBusy(false);
      }
      reset({ url: "" });
      await showToast({ style: Toast.Style.Success, title: "Added to Gopeed" });
      await showCommand("downloads", id);
    },
  });

  async function fromClipboard() {
    const text = await Clipboard.readText();
    if (text && validLink(text)) {
      reset({ url: text.trim() });
    } else {
      setValidationError(
        "url",
        "The clipboard does not contain a supported link.",
      );
    }
  }

  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Download"
            icon={Icon.Plus}
            onSubmit={handleSubmit}
          />
          <Action
            title="Use Link from Clipboard"
            icon={Icon.Clipboard}
            onAction={fromClipboard}
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
          />
          <Action
            title="Manage Downloads"
            icon={Icon.List}
            onAction={() => showCommand("downloads")}
          />
          <Action
            title="Configure Gopeed"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.url}
        title="URL"
        placeholder="https://example.com/file.zip or magnet:?xt=…"
        autoFocus
      />
      <Form.Description text="Review the link and press ⌘↵ to add it to Gopeed’s default download folder." />
    </Form>
  );
}
