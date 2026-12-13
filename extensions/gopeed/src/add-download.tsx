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
import { useRef, useState } from "react";
import { addTask, validLink } from "./client";
import { showCommand } from "./launch";

export default function AddDownload() {
  const [url, setURL] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  function change(text: string) {
    setURL(text);
    setError(undefined);
  }
  async function fromClipboard() {
    const text = await Clipboard.readText();
    if (text && validLink(text)) change(text.trim());
    else setError("The clipboard does not contain a supported link.");
  }
  async function submit(values: { url: string }) {
    if (sending.current) return;
    if (!validLink(values.url)) {
      setError(
        "Enter an HTTP, HTTPS or magnet link without embedded credentials.",
      );
      return;
    }
    sending.current = true;
    setBusy(true);
    let id: string;
    try {
      id = await addTask(getPreferenceValues<Preferences>(), values.url);
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Confirm Download",
        message:
          error instanceof Error ? error.message : "Check the Gopeed queue.",
      });
      return;
    } finally {
      sending.current = false;
      setBusy(false);
    }
    change("");
    await showToast({ style: Toast.Style.Success, title: "Added to Gopeed" });
    await showCommand("downloads", id);
  }

  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Download"
            icon={Icon.Plus}
            onSubmit={submit}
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
        id="url"
        title="URL"
        value={url}
        onChange={change}
        error={error}
        placeholder="https://example.com/file.zip or magnet:?xt=…"
        autoFocus
      />
      <Form.Description text="Review the link and press ⌘↵ to add it to Gopeed’s default download folder." />
    </Form>
  );
}
