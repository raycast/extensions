import {
  Action,
  ActionPanel,
  Form,
  getPreferenceValues,
  Icon,
  showToast,
  Toast,
} from "@raycast/api";
import { type ReactNode, useCallback, useRef, useState } from "react";

const TRAILING_SLASHES_REGEX = /\/+$/;

export default function QuickMemo() {
  const { apiToken, serverUrl } = getPreferences();
  const isSavingRef = useRef<boolean>(false);
  const contentRef = useRef("");
  const [isSaving, setIsSaving] = useState(false);
  const [content, setContent] = useState("");
  const [memoSaved, setMemoSaved] = useState(false);

  const handleSubmit = useCallback(
    async (values: { content: unknown }) => {
      if (isSavingRef.current) {
        return;
      }

      isSavingRef.current = true;
      setIsSaving(true);

      try {
        const saved = await saveMemo(values.content, serverUrl, apiToken);
        const submittedContent =
          typeof values.content === "string" ? values.content : "";
        if (saved && contentRef.current === submittedContent) {
          contentRef.current = "";
          setContent("");
          setMemoSaved(true);
        }
      } finally {
        isSavingRef.current = false;
        setIsSaving(false);
      }
    },
    [apiToken, serverUrl],
  );

  const handleContentChange = useCallback((value: string) => {
    contentRef.current = value;
    setContent(value);
    setMemoSaved(false);
  }, []);

  let saveStatus: ReactNode = null;
  if (memoSaved) {
    saveStatus = (
      <Form.Description text="Memo added to Kiroku." title="Saved" />
    );
  } else if (isSaving) {
    saveStatus = (
      <Form.Description
        text="Waiting for Kiroku to confirm the save."
        title="Saving"
      />
    );
  }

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
      {saveStatus}
      <Form.TextArea
        id="content"
        onChange={handleContentChange}
        placeholder="Write a memo... Use #tags if you like."
        title="Memo"
        value={content}
      />
    </Form>
  );
}

function getPreferences(): Preferences.QuickMemo {
  const preferences = getPreferenceValues<Preferences.QuickMemo>();
  return {
    apiToken: preferences.apiToken.trim(),
    serverUrl: preferences.serverUrl.trim().replace(TRAILING_SLASHES_REGEX, ""),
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
