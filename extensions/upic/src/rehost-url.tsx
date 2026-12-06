import { useEffect, useState } from "react";
import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Toast,
  popToRoot,
  showHUD,
  showToast,
} from "@raycast/api";
import { buildRemoteURLRoute, isValidHttpURL, triggerUPicRoute } from "./upic";

interface FormValues {
  url: string;
  target: string;
}

export default function Command() {
  const [urlValue, setUrlValue] = useState("");
  const [urlError, setUrlError] = useState<string | undefined>();

  useEffect(() => {
    void Clipboard.readText().then((clip) => {
      const trimmed = clip?.trim();
      if (trimmed && isValidHttpURL(trimmed)) {
        setUrlValue(trimmed);
      }
    });
  }, []);

  async function handleSubmit(values: FormValues) {
    const trimmed = values.url.trim();
    if (!isValidHttpURL(trimmed)) {
      setUrlError("Enter a valid http:// or https:// URL.");
      return;
    }

    try {
      const route = buildRemoteURLRoute(trimmed, values.target);
      await triggerUPicRoute(route);
      await showHUD("Re-hosting URL with uPic…");
      await popToRoot();
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to trigger uPic",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Re-Host with UPic"
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="url"
        title="Image or File URL"
        placeholder="https://example.com/image.png"
        value={urlValue}
        error={urlError}
        onChange={(next) => {
          setUrlValue(next);
          if (urlError) setUrlError(undefined);
        }}
      />
      <Form.TextField
        id="target"
        title="Destination Name"
        placeholder="Optional (uses current uPic default destination)"
      />
    </Form>
  );
}
