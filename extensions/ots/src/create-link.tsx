import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Toast,
  getPreferenceValues,
  popToRoot,
  showHUD,
  showToast,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useRef } from "react";
import { DEFAULT_EXPIRY, EXPIRY_OPTIONS, findExpiry } from "./lib/expiry";
import { createSecret } from "./lib/ots";
import { DEFAULT_REGION, REGION_OPTIONS, isRegion } from "./lib/regions";
import { MAX_SECRET_LENGTH, validateSecret } from "./lib/secret";
import { VERSION } from "./lib/version";

type FormValues = { secret: string; expiry: string; region: string };

function secretError(secret: string | undefined): string | undefined {
  const check = validateSecret(secret);
  if (check.ok) return undefined;
  return check.reason === "empty" ? "Secret is required" : check.message;
}

export default function Command() {
  const preferences = getPreferenceValues<Preferences>();
  const defaultExpiry = findExpiry(preferences.defaultExpiry ?? DEFAULT_EXPIRY).value;
  const defaultRegion =
    preferences.defaultRegion && isRegion(preferences.defaultRegion) ? preferences.defaultRegion : DEFAULT_REGION;

  const isSubmitting = useRef(false);

  async function submit(values: FormValues) {
    if (isSubmitting.current) return;
    const check = validateSecret(values.secret);
    if (!check.ok) return;

    isSubmitting.current = true;
    try {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Creating link…" });
      const expiry = findExpiry(values.expiry);
      const region = isRegion(values.region) ? values.region : DEFAULT_REGION;
      let url: string;
      try {
        ({ url } = await createSecret({
          plaintext: check.secret,
          expiresInSeconds: expiry.seconds,
          region,
          clientVersion: VERSION,
        }));
      } catch (error) {
        await toast.hide();
        await showFailureToast(error, {
          title: "Couldn't reach OTS",
          primaryAction: {
            title: "Retry",
            shortcut: { modifiers: ["cmd"], key: "r" },
            onAction: () => submit(values),
          },
        });
        return;
      }
      try {
        await Clipboard.copy(url, { concealed: true });
      } catch (error) {
        await toast.hide();
        await showFailureToast(error, { title: "Couldn't copy link" });
        return;
      }
      await popToRoot();
      await showHUD(`One-time link copied · expires in ${expiry.shortLabel}`);
    } finally {
      isSubmitting.current = false;
    }
  }

  const { handleSubmit, itemProps, values, setValue } = useForm<FormValues>({
    onSubmit: submit,
    initialValues: { secret: "", expiry: defaultExpiry, region: defaultRegion },
    validation: { secret: secretError },
  });

  const { isLoading } = usePromise(Clipboard.readText, [], {
    onData: (text) => {
      if (text) setValue("secret", (current) => (current === "" ? text : current));
    },
  });

  const length = values.secret.length;
  const counter = `${length.toLocaleString("en-US")} / ${MAX_SECRET_LENGTH.toLocaleString("en-US")} characters`;
  const liveError = length > MAX_SECRET_LENGTH ? secretError(values.secret) : undefined;

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Link" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Encrypted on your Mac with AES-256-GCM. The key lives only in the link, and OTS never sees it." />
      <Form.TextArea
        {...itemProps.secret}
        title="Secret"
        placeholder="Enter the secret to share"
        error={itemProps.secret.error ?? liveError}
        info={counter}
      />
      <Form.Description text={counter} />
      <Form.Separator />
      <Form.Dropdown {...itemProps.expiry} title="Expires In">
        {EXPIRY_OPTIONS.map((option) => (
          <Form.Dropdown.Item key={option.value} value={option.value} title={option.label} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown {...itemProps.region} title="Region">
        {REGION_OPTIONS.map((option) => (
          <Form.Dropdown.Item key={option.value} value={option.value} title={option.label} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
