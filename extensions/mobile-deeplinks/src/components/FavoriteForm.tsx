import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Toast,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useForm } from "@raycast/utils";
import { isValidDeeplink, normalizeDeeplink } from "../url";

interface FavoriteFormValues {
  label: string;
  url: string;
}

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
  const { handleSubmit, itemProps } = useForm<FavoriteFormValues>({
    initialValues: {
      label: initialLabel,
      url: initialUrl,
    },
    validation: {
      label: (value) => {
        if (!value?.trim()) {
          return "Enter a label for this favorite.";
        }
      },
      url: (value) => {
        const cleanUrl = normalizeDeeplink(value ?? "");
        if (!isValidDeeplink(cleanUrl)) {
          return "Enter a valid URI such as scheme://path or https://...";
        }
      },
    },
    async onSubmit(values) {
      const cleanLabel = values.label.trim();
      const cleanUrl = normalizeDeeplink(values.url);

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
    },
  });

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
        title="Label"
        placeholder="e.g. Onboarding flow, Staging profile"
        {...itemProps.label}
      />
      <Form.TextField
        title="Deeplink URL"
        placeholder="myapp://path or https://example.com/..."
        {...itemProps.url}
      />
    </Form>
  );
}
