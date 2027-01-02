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
import { showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";
import { gpgConfig } from "./lib/config";
import { armorBlock } from "./lib/gpg";
import { decryptText } from "./lib/operations";

type Values = {
  message: string;
  passphrase?: string;
};

export default function DecryptText() {
  const [message, setMessage] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { push } = useNavigation();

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
      const plaintext = await decryptText(gpgConfig(), values.message, passphrase || undefined);
      await Clipboard.copy(plaintext);
      // The form stays mounted under the pushed result; clear the passphrase so
      // "Decrypt Another" never reuses it for a different message or key.
      setPassphrase("");
      push(<DecryptedMessage plaintext={plaintext} />);
      showToast({ style: Toast.Style.Success, title: "Decrypted and copied" });
    } catch (error) {
      showFailureToast(error, { title: "Could Not Decrypt" });
    } finally {
      setIsSubmitting(false);
    }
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
        value={passphrase}
        onChange={setPassphrase}
        info="Passed to GnuPG through a pipe, never written to disk. gpg-agent caches it for 10 minutes."
      />
      <Form.Description text="OpenPGP messages usually start with -----BEGIN PGP MESSAGE-----." />
    </Form>
  );
}

/** Pushed on top of the form so Escape returns to it instead of closing the command. */
function DecryptedMessage({ plaintext }: { plaintext: string }) {
  const { pop } = useNavigation();

  return (
    <Detail
      navigationTitle="Decrypted Message"
      markdown={["Copied to the clipboard.", "", armorBlock(plaintext.trim())].join("\n")}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Plaintext" content={plaintext} icon={Icon.Clipboard} />
          <Action.Paste title="Paste Plaintext" content={plaintext} icon={Icon.Text} />
          <Action title="Decrypt Another" icon={Icon.LockUnlocked} onAction={pop} />
          <Action title="Done" icon={Icon.CheckCircle} onAction={popToRoot} />
        </ActionPanel>
      }
    />
  );
}
