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
import { useEffect, useRef, useState } from "react";
import { DEFAULT_EXPIRY, EXPIRY_OPTIONS, findExpiry } from "./lib/expiry";
import { createSecret } from "./lib/ots";
import { DEFAULT_REGION, REGION_OPTIONS, isRegion } from "./lib/regions";
import { MAX_SECRET_LENGTH, validateSecret } from "./lib/secret";
import { VERSION } from "./lib/version";

type FormValues = { secret: string; expiry: string; region: string };

export default function Command() {
  const preferences = getPreferenceValues<Preferences>();
  const defaultExpiry = findExpiry(preferences.defaultExpiry ?? DEFAULT_EXPIRY).value;
  const defaultRegion =
    preferences.defaultRegion && isRegion(preferences.defaultRegion) ? preferences.defaultRegion : DEFAULT_REGION;

  const [secret, setSecret] = useState("");
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const isSubmitting = useRef(false);

  useEffect(() => {
    Clipboard.readText()
      .then((text) => {
        if (text) setSecret((current) => (current === "" ? text : current));
      })
      .catch(() => {});
  }, []);

  const tooLong = secret.length > MAX_SECRET_LENGTH;
  let error: string | undefined;
  if (hasAttemptedSubmit || tooLong) {
    const check = validateSecret(secret);
    if (!check.ok) error = check.reason === "empty" ? "Secret is required" : check.message;
  }

  async function submit(values: FormValues) {
    if (isSubmitting.current) return;
    setHasAttemptedSubmit(true);
    const check = validateSecret(values.secret);
    if (!check.ok) return;

    isSubmitting.current = true;
    const toast = await showToast({ style: Toast.Style.Animated, title: "Creating link…" });
    try {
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
      } catch (failure) {
        toast.style = Toast.Style.Failure;
        toast.title = "Couldn't reach OTS";
        toast.message = failure instanceof Error ? failure.message : String(failure);
        toast.primaryAction = {
          title: "Retry",
          shortcut: { modifiers: ["cmd"], key: "r" },
          onAction: () => submit(values),
        };
        return;
      }
      try {
        await Clipboard.copy(url, { concealed: true });
      } catch (failure) {
        toast.style = Toast.Style.Failure;
        toast.title = "Couldn't copy link";
        toast.message = failure instanceof Error ? failure.message : String(failure);
        return;
      }
      await popToRoot();
      await showHUD(`One-time link copied · expires in ${expiry.shortLabel}`);
    } finally {
      isSubmitting.current = false;
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Link" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Encrypted on your Mac with AES-256-GCM. The key lives only in the link, and OTS never sees it." />
      <Form.TextArea
        id="secret"
        title="Secret"
        value={secret}
        onChange={setSecret}
        error={error}
        info={`${secret.length.toLocaleString("en-US")} / ${MAX_SECRET_LENGTH.toLocaleString("en-US")} characters`}
      />
      <Form.Description
        text={`${secret.length.toLocaleString("en-US")} / ${MAX_SECRET_LENGTH.toLocaleString("en-US")} characters`}
      />
      <Form.Separator />
      <Form.Dropdown id="expiry" title="Expires In" defaultValue={defaultExpiry}>
        {EXPIRY_OPTIONS.map((option) => (
          <Form.Dropdown.Item key={option.value} value={option.value} title={option.label} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown id="region" title="Region" defaultValue={defaultRegion}>
        {REGION_OPTIONS.map((option) => (
          <Form.Dropdown.Item key={option.value} value={option.value} title={option.label} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
