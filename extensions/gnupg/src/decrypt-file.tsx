import { Action, ActionPanel, Form, getSelectedFinderItems, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useEffect, useState } from "react";
import { FileResult, FileResults } from "./components/FileResults";
import { gpgConfig } from "./lib/config";
import { decryptedPath } from "./lib/files";
import { decryptFile } from "./lib/operations";

export default function DecryptFiles() {
  const [files, setFiles] = useState<string[]>([]);
  const [passphrase, setPassphrase] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { push } = useNavigation();

  useEffect(() => {
    getSelectedFinderItems()
      .then((items) => setFiles((current) => (current.length ? current : items.map((item) => item.path))))
      .catch(() => undefined);
  }, []);

  async function handleSubmit() {
    if (!files.length) {
      showToast({ style: Toast.Style.Failure, title: "Choose at least one file" });
      return;
    }

    setIsSubmitting(true);
    const config = gpgConfig();
    const collected: FileResult[] = [];

    try {
      for (const file of files) {
        const output = decryptedPath(file);
        try {
          await decryptFile(config, file, output, passphrase || undefined);
          collected.push({ path: output, source: file, ok: true });
        } catch (error) {
          collected.push({
            path: output,
            source: file,
            ok: false,
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }

      // The form stays mounted under the pushed result; clear the passphrase so
      // "Decrypt Another" never reuses it for a different file or key.
      setPassphrase("");
      push(<FileResults results={collected} />);

      const succeeded = collected.filter((result) => result.ok).length;
      showToast({
        style: succeeded === collected.length ? Toast.Style.Success : Toast.Style.Failure,
        title: `${succeeded} of ${collected.length} decrypted`,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Decrypt Files" icon={Icon.LockUnlocked} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="files"
        title="Files"
        value={files}
        onChange={setFiles}
        allowMultipleSelection
        canChooseDirectories={false}
        canChooseFiles
      />
      <Form.PasswordField
        id="passphrase"
        title="Passphrase"
        placeholder="Leave empty if gpg-agent remembers it"
        value={passphrase}
        onChange={setPassphrase}
        info="Passed to GnuPG through a pipe, never written to disk. gpg-agent caches it for 10 minutes."
      />
      <Form.Description text="Decrypted copies are written next to the originals with the .gpg extension removed." />
    </Form>
  );
}
