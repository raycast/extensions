import {
  Action,
  ActionPanel,
  Form,
  getPreferenceValues,
  Icon,
  showToast,
  Toast,
} from "@raycast/api";
import { useState } from "react";

type Preferences = {
  apiToken: string;
  serverUrl: string;
};

export default function QuickMemo() {
  const { apiToken, serverUrl } = getPreferences();
  const [content, setContent] = useState("");
  const [memoSaved, setMemoSaved] = useState(false);

  const handleSubmit = async (values: { content: unknown }) => {
    const saved = await saveMemo(values.content, serverUrl, apiToken);
    if (saved) {
      setContent("");
      setMemoSaved(true);
    }
  };

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={Icon.Pencil}
            onSubmit={handleSubmit}
            title="Save Memo"
          />
        </ActionPanel>
      }
    >
      {memoSaved ? (
        <Form.Description text="Memo added to Kiroku." title="Saved" />
      ) : null}
      <Form.TextArea
        id="content"
        onChange={(value) => {
          setContent(value);
          setMemoSaved(false);
        }}
        placeholder="Write a memo... Use #tags if you like."
        title="Memo"
        value={content}
      />
    </Form>
  );
}

function getPreferences(): Preferences {
  const preferences = getPreferenceValues<Preferences>();
  return {
    apiToken: preferences.apiToken.trim(),
    serverUrl: preferences.serverUrl.trim().replace(/\/+$/, ""),
  };
}

async function saveMemo(
  rawContent: unknown,
  serverUrl: string,
  apiToken: string,
): Promise<boolean> {
  const content = typeof rawContent === "string" ? rawContent.trim() : "";
  if (!content) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Memo is empty",
    });
    return false;
  }

  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Saving memo",
  });

  try {
    const response = await fetch(`${serverUrl}/api/v1/memos`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "text/plain; charset=utf-8",
      },
      body: content,
    });

    if (!response.ok) {
      const details = await response.text();
      throw new Error(details || `Kiroku returned HTTP ${response.status}`);
    }

    toast.style = Toast.Style.Success;
    toast.title = "Memo saved to Kiroku";
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not save memo";
    toast.message =
      error instanceof Error
        ? error.message
        : "Check the server URL and API token.";
    return false;
  }
}
