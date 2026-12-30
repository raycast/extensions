import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  popToRoot,
  showHUD,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { buildRemoteURLRoute, isValidHttpURL, triggerUPicRoute } from "./upic";

interface FormValues {
  url: string;
  target: string;
}

export default function Command() {
  const { handleSubmit, itemProps, setValue } = useForm<FormValues>({
    async onSubmit(values) {
      try {
        const route = buildRemoteURLRoute(values.url.trim(), values.target);
        await triggerUPicRoute(route);
        await showHUD("Re-hosting URL with uPic…");
        await popToRoot();
      } catch (err) {
        await showFailureToast(err, { title: "Failed to trigger uPic" });
      }
    },
    validation: {
      url(value) {
        if (!value || !isValidHttpURL(value)) {
          return "Enter a valid http:// or https:// URL.";
        }
      },
    },
  });

  const { isLoading } = usePromise(
    async () => {
      const clip = await Clipboard.readText();
      const trimmed = clip?.trim();
      return trimmed && isValidHttpURL(trimmed) ? trimmed : "";
    },
    [],
    {
      onData(initialUrl) {
        if (initialUrl) {
          setValue("url", initialUrl);
        }
      },
    },
  );

  return (
    <Form
      isLoading={isLoading}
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
        title="Image or File URL"
        placeholder="https://example.com/image.png"
        {...itemProps.url}
      />
      <Form.TextField
        title="Destination Name"
        placeholder="Optional (uses current uPic default destination)"
        {...itemProps.target}
      />
    </Form>
  );
}
