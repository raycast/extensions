import { Action, ActionPanel, Form, getSelectedFinderItems, Icon, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { FileResult, FileResults } from "./components/FileResults";
import { RecipientPicker } from "./components/RecipientPicker";
import { gpgConfig } from "./lib/config";
import { confirmUntrustedKey } from "./lib/feedback";
import { encryptedPath } from "./lib/files";
import { GpgError } from "./lib/gpg";
import { listKeys } from "./lib/keys";
import { encryptFile } from "./lib/operations";

type Values = {
  recipients: string[];
};

export default function EncryptFiles() {
  const { data: keys = [], isLoading: isLoadingKeys } = usePromise(listKeys, [gpgConfig()]);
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
    if (!values.recipients?.length) {
      showToast({ style: Toast.Style.Failure, title: "Choose at least one recipient" });
      return;
    }

    setIsSubmitting(true);
    const config = gpgConfig();
    const collected: FileResult[] = [];
    let trustAlways = false;

    for (const file of files) {
      const output = encryptedPath(file);
      try {
        await encryptFile(config, file, output, { recipients: values.recipients, trustAlways });
        collected.push({ path: output, source: file, ok: true });
      } catch (error) {
        if (error instanceof GpgError && error.isUntrustedKey && !trustAlways) {
          if (await confirmUntrustedKey(error)) {
            trustAlways = true;
            try {
              await encryptFile(config, file, output, { recipients: values.recipients, trustAlways });
              collected.push({ path: output, source: file, ok: true });
              continue;
            } catch (retryError) {
              collected.push({ path: output, source: file, ok: false, message: errorMessage(retryError) });
              continue;
            }
          }
          return;
        }
        collected.push({ path: output, source: file, ok: false, message: errorMessage(error) });
      }
    }

    setResults(collected);
    setIsSubmitting(false);

    const succeeded = collected.filter((result) => result.ok).length;
    showToast({
      style: succeeded === collected.length ? Toast.Style.Success : Toast.Style.Failure,
      title: `${succeeded} of ${collected.length} encrypted`,
    });
  }

  if (results) {
    return <FileResults results={results} navigationTitle="Encrypted Files" />;
  }

  return (
    <Form
      isLoading={isSubmitting || isLoadingKeys}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Encrypt Files" icon={Icon.Lock} onSubmit={handleSubmit} />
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
      <RecipientPicker keys={keys} />
      <Form.Description text="Encrypted copies are written next to the originals with a .gpg extension." />
    </Form>
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
