import { Action, ActionPanel, Clipboard, Detail, Form, Icon, popToRoot, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { gpgConfig } from "./lib/config";
import { failureToast } from "./lib/feedback";
import { armorBlock } from "./lib/gpg";
import { decryptText } from "./lib/operations";

type Values = {
  message: string;
  passphrase?: string;
};

export default function DecryptText() {
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    Clipboard.readText()
      .then((clipboard) => {
        if (clipboard?.includes("BEGIN PGP MESSAGE")) {
          setMessage((current) => (current ? current : clipboard));
        }
      })
      .catch(() => undefined);
  }, []);

  async function handleSubmit(values: Values) {
    if (!values.message.trim()) {
      showToast({ style: Toast.Style.Failure, title: "Nothing to decrypt" });
      return;
    }

    setIsSubmitting(true);
    try {
      const plaintext = await decryptText(gpgConfig(), values.message, values.passphrase || undefined);
      setResult(plaintext);
      await Clipboard.copy(plaintext);
      showToast({ style: Toast.Style.Success, title: "Decrypted and copied" });
    } catch (error) {
      failureToast(error, "Could Not Decrypt");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (result !== undefined) {
    return (
      <Detail
        navigationTitle="Decrypted Message"
        markdown={[`Copied to the clipboard.`, "", armorBlock(result.trim())].join("\n")}
        actions={
          <ActionPanel>
            <Action.CopyToClipboard title="Copy Plaintext" content={result} icon={Icon.Clipboard} />
            <Action.Paste title="Paste Plaintext" content={result} icon={Icon.Text} />
            <Action title="Decrypt Another" icon={Icon.LockUnlocked} onAction={() => setResult(undefined)} />
            <Action title="Done" icon={Icon.CheckCircle} onAction={popToRoot} />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Form
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Decrypt Text" icon={Icon.LockUnlocked} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="message"
        title="Encrypted Message"
        placeholder="Paste the armored PGP message"
        value={message}
        onChange={setMessage}
        autoFocus
        enableMarkdown={false}
      />
      <Form.PasswordField
        id="passphrase"
        title="Passphrase"
        placeholder="Leave empty if gpg-agent remembers it"
        info="Passed to GnuPG through a pipe, never written to disk. gpg-agent caches it for 10 minutes."
      />
      <Form.Description text="OpenPGP messages usually start with -----BEGIN PGP MESSAGE-----." />
    </Form>
  );
}
