import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Toast,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useState } from "react";
import { isValidDeeplink, normalizeDeeplink } from "../url";

export interface FavoriteFormProps {
  initialId?: string;
  initialLabel?: string;
  initialUrl?: string;
  onSave: (input: { id?: string; label: string; url: string }) => Promise<void>;
}

export function FavoriteForm({
  initialId,
  initialLabel = "",
  initialUrl = "",
  onSave,
}: FavoriteFormProps) {
  const { pop } = useNavigation();
  const [label, setLabel] = useState(initialLabel);
  const [url, setUrl] = useState(initialUrl);
  const [labelError, setLabelError] = useState<string | undefined>();
  const [urlError, setUrlError] = useState<string | undefined>();

  async function handleSubmit(values: { label: string; url: string }) {
    const cleanLabel = values.label.trim();
    const cleanUrl = normalizeDeeplink(values.url);

    let hasError = false;
    if (!cleanLabel) {
      setLabelError("Enter a label for this favorite.");
      hasError = true;
    } else {
      setLabelError(undefined);
    }

    if (!isValidDeeplink(cleanUrl)) {
      setUrlError("Enter a valid URI such as scheme://path or https://...");
      hasError = true;
    } else {
      setUrlError(undefined);
    }

    if (hasError) {
      return;
    }

    await onSave({
      id: initialId,
      label: cleanLabel,
      url: cleanUrl,
    });
    await showToast({
      style: Toast.Style.Success,
      title: initialId ? "Favorite updated" : "Favorite saved",
      message: cleanLabel,
    });
    pop();
  }

  return (
    <Form
      navigationTitle={
        initialId ? "Edit Favorite Deeplink" : "Save Favorite Deeplink"
      }
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={initialId ? "Update Favorite" : "Save Favorite"}
            icon={Icon.Star}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="label"
        title="Label"
        placeholder="e.g. Onboarding flow, Staging profile"
        value={label}
        error={labelError}
        onChange={(value) => {
          setLabel(value);
          if (labelError) {
            setLabelError(undefined);
          }
        }}
      />
      <Form.TextField
        id="url"
        title="Deeplink URL"
        placeholder="myapp://path or https://example.com/..."
        value={url}
        error={urlError}
        onChange={(value) => {
          setUrl(value);
          if (urlError) {
            setUrlError(undefined);
          }
        }}
      />
    </Form>
  );
}
