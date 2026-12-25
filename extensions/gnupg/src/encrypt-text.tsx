import {
  Action,
  ActionPanel,
  Clipboard,
  Detail,
  Form,
  Icon,
  popToRoot,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { RecipientPicker } from "./components/RecipientPicker";
import { gpgConfig } from "./lib/config";
import { confirmUntrustedKey } from "./lib/feedback";
import { armorBlock, GpgError } from "./lib/gpg";
import { listKeys } from "./lib/keys";
import { encryptText } from "./lib/operations";

type Values = {
  text: string;
  recipients: string[];
};

export default function EncryptText() {
  const { data: keys = [], isLoading: isLoadingKeys, error: keysError } = usePromise(listKeys, [gpgConfig()]);
  const { push } = useNavigation();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(values: Values) {
    if (!values.text.trim()) {
      showToast({ style: Toast.Style.Failure, title: "Nothing to encrypt" });
      return;
    }
    if (!values.recipients?.length) {
      showToast({ style: Toast.Style.Failure, title: "Choose at least one recipient" });
      return;
    }

    setIsSubmitting(true);
    const config = gpgConfig();

    try {
      let armored: string;
      try {
        armored = await encryptText(config, values.text, { recipients: values.recipients });
      } catch (error) {
        if (!(error instanceof GpgError) || !error.isUntrustedKey) throw error;
        if (!(await confirmUntrustedKey(error))) return;
        armored = await encryptText(config, values.text, {
          recipients: values.recipients,
          trustAlways: true,
        });
      }

      await Clipboard.copy(armored);
      push(<EncryptedMessage armored={armored} count={values.recipients.length} />);
      showToast({ style: Toast.Style.Success, title: "Encrypted and copied" });
    } catch (error) {
      showFailureToast(error, { title: "Could Not Encrypt" });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={isSubmitting || isLoadingKeys}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Encrypt Text" icon={Icon.Lock} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="text"
        title="Text"
        placeholder="Paste the text you want to encrypt"
        autoFocus
        enableMarkdown={false}
      />
      <RecipientPicker keys={keys} />
      {keysError ? <Form.Description title="Keyring" text={keysError.message} /> : null}
    </Form>
  );
}

type EncryptedMessageProps = {
  armored: string;
  count: number;
};

/** Pushed on top of the form so Escape returns to it and edits the same recipients. */
function EncryptedMessage({ armored, count }: EncryptedMessageProps) {
  const { pop } = useNavigation();

  return (
    <Detail
      navigationTitle="Encrypted Message"
      markdown={[
        `Encrypted for ${count} ${count === 1 ? "recipient" : "recipients"}. Copied to the clipboard.`,
        "",
        armorBlock(armored.trim()),
      ].join("\n")}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Encrypted Text" content={armored} icon={Icon.Clipboard} />
          <Action title="Encrypt Something Else" icon={Icon.Plus} onAction={pop} />
          <Action title="Done" icon={Icon.CheckCircle} onAction={popToRoot} />
        </ActionPanel>
      }
    />
  );
}
