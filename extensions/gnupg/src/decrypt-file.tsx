import { Action, ActionPanel, Form, getSelectedFinderItems, Icon, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { FileResult, FileResults } from "./components/FileResults";
import { gpgConfig } from "./lib/config";
import { decryptedPath } from "./lib/files";
import { decryptFile } from "./lib/operations";

type Values = {
  passphrase?: string;
};

export default function DecryptFiles() {
  const [files, setFiles] = useState<string[]>([]);
  const [results, setResults] = useState<FileResult[]>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    getSelectedFinderItems()
      .then((items) => setFiles((current) => (current.length ? current : items.map((item) => item.path))))
      .catch(() => undefined);
  }, []);

  async function handleSubmit(values: Values) {
    if (!files.length) {
      showToast({ style: Toast.Style.Failure, title: "Choose at least one file" });
      return;
    }

    setIsSubmitting(true);
    const config = gpgConfig();
    const collected: FileResult[] = [];

    for (const file of files) {
      const output = decryptedPath(file);
      try {
        await decryptFile(config, file, output, values.passphrase || undefined);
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

    setResults(collected);
    setIsSubmitting(false);

    const succeeded = collected.filter((result) => result.ok).length;
    showToast({
      style: succeeded === collected.length ? Toast.Style.Success : Toast.Style.Failure,
      title: `${succeeded} of ${collected.length} decrypted`,
    });
  }

  if (results) {
    return <FileResults results={results} navigationTitle="Decrypted Files" />;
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
        info="Passed to GnuPG through a pipe, never written to disk. gpg-agent caches it for 10 minutes."
      />
      <Form.Description text="Decrypted copies are written next to the originals with the .gpg extension removed." />
    </Form>
  );
}
