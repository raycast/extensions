import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Icon,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { LANGUAGES, chatUrl, selectionOrClipboard, translateText } from "./flisk";

export default function Command() {
  const { primaryLanguage } = getPreferenceValues<{ primaryLanguage: string }>();
  const [text, setText] = useState("");
  const [to, setTo] = useState(primaryLanguage);
  const [result, setResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    selectionOrClipboard().then((t) => t && setText(t));
  }, []);

  async function run() {
    if (!text.trim()) return;
    setLoading(true);
    setError(null);
    try {
      setResult(await translateText(text, to));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      showToast({
        style: Toast.Style.Failure,
        title: "Translation failed",
        message: String(e instanceof Error ? e.message : e),
      });
    } finally {
      setLoading(false);
    }
  }

  if (result !== null && !error) {
    return (
      <Detail
        markdown={`${result}\n\n---\n*Translated to ${to} by [Flisk Inference](https://inference.flisk.si), free.*`}
        actions={
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Translation" content={result} />
            <Action.Paste title="Paste Translation" content={result} />
            <Action title="Translate Again" icon={Icon.ArrowLeft} onAction={() => setResult(null)} />
            <Action.OpenInBrowser title="Continue in Flisk Chat" url={chatUrl(`Translate to ${to}: ${text}`)} />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Form
      isLoading={loading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Translate" icon={Icon.Globe} onSubmit={run} />
          <Action title="Open Extension Preferences" onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="text"
        title="Text"
        value={text}
        onChange={setText}
        placeholder="Type or select text anywhere"
      />
      <Form.Dropdown id="to" title="Translate to" value={to} onChange={setTo}>
        {LANGUAGES.map((l) => (
          <Form.Dropdown.Item key={l} value={l} title={l} />
        ))}
      </Form.Dropdown>
      {error && <Form.Description title="Error" text={error} />}
    </Form>
  );
}
