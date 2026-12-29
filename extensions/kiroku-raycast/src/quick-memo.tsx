import {
  Action,
  ActionPanel,
  Form,
  getPreferenceValues,
  Icon,
  showToast,
  Toast,
} from "@raycast/api";

type Preferences = {
  apiToken: string;
  serverUrl: string;
};

export default function QuickMemo() {
  const { apiToken, serverUrl } = getPreferences();

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={Icon.Pencil}
            onSubmit={(values) => saveMemo(values.content, serverUrl, apiToken)}
            title="Save Memo"
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="content"
        placeholder="Write a memo... Use #tags if you like."
        title="Memo"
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
): Promise<void> {
  const content = typeof rawContent === "string" ? rawContent.trim() : "";
  if (!content) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Memo is empty",
    });
    return;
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
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not save memo";
    toast.message =
      error instanceof Error
        ? error.message
        : "Check the server URL and API token.";
  }
}
