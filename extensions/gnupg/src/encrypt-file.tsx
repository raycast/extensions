import { Action, ActionPanel, Form, getSelectedFinderItems, Icon, showToast, Toast, useNavigation } from "@raycast/api";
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
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { push } = useNavigation();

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

    try {
      for (let index = 0; index < files.length; index++) {
        const file = files[index];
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
              } catch (retryError) {
                collected.push({ path: output, source: file, ok: false, message: errorMessage(retryError) });
              }
              continue;
            }

            // Cancelled: record this file and the remaining ones as not encrypted
            // and finish normally so the form stops loading and shows the results.
            for (const skipped of files.slice(index)) {
              collected.push({
                path: encryptedPath(skipped),
                source: skipped,
                ok: false,
                message: "Cancelled because the key is not trusted.",
              });
            }
            break;
          }
          collected.push({ path: output, source: file, ok: false, message: errorMessage(error) });
        }
      }

      push(<FileResults results={collected} />);

      const succeeded = collected.filter((result) => result.ok).length;
      showToast({
        style: succeeded === collected.length ? Toast.Style.Success : Toast.Style.Failure,
        title: `${succeeded} of ${collected.length} encrypted`,
      });
    } finally {
      setIsSubmitting(false);
    }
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
