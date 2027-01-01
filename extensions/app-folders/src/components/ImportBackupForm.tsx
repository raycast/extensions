import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import fs from "fs/promises";
import { useSubmitLock } from "../utils/formHelpers";
import { t } from "../utils/i18n";
import { importFoldersJSON, MAX_BACKUP_FILE_BYTES } from "../utils/storage";

interface ImportBackupFormProps {
  onImported: () => unknown | Promise<unknown>;
}

interface ImportBackupValues {
  backupFile: string[];
  jsonText: string;
  mode: string;
}

export function ImportBackupForm({ onImported }: ImportBackupFormProps) {
  const { pop } = useNavigation();
  const { isSubmitting, runLocked } = useSubmitLock();

  const { handleSubmit, itemProps } = useForm<ImportBackupValues>({
    async onSubmit(values) {
      await runLocked(async () => {
        try {
          const filePath = values.backupFile[0]?.trim();
          let rawJson = values.jsonText.trim();

          if (filePath) {
            const stat = await fs.stat(filePath).catch(() => null);
            if (!stat || !stat.isFile()) {
              throw new Error(t.importErrorFileUnreadable);
            }
            if (stat.size > MAX_BACKUP_FILE_BYTES) {
              throw new Error(t.importErrorFileTooLarge);
            }
            rawJson = await fs.readFile(filePath, "utf8");
          } else if (!rawJson) {
            await showToast({
              style: Toast.Style.Failure,
              title: t.importFileOrTextRequired,
            });
            return;
          }

          const resolvedMode = values.mode === "replace" ? "replace" : "merge";
          const { importedCount, resetBrowserCount } = await importFoldersJSON(
            rawJson,
            resolvedMode,
          );
          await showToast({
            style: Toast.Style.Success,
            title: t.importSuccessTitle,
            message: t.importSuccessMessage(importedCount, resetBrowserCount),
          });
          await onImported();
          pop();
        } catch (err) {
          await showFailureToast(err, { title: t.errorTitle });
        }
      });
    },
    initialValues: {
      backupFile: [],
      jsonText: "",
      mode: "merge",
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={t.importSubmit}
            icon={Icon.Upload}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Description text={t.importBackupFileDesc} />

      <Form.FilePicker
        {...itemProps.backupFile}
        title={t.importFileField}
        canChooseFiles={true}
        canChooseDirectories={false}
        allowMultipleSelection={false}
      />

      <Form.TextArea
        {...itemProps.jsonText}
        title={t.importJsonField}
        placeholder={t.importJsonPlaceholder}
      />

      <Form.Dropdown {...itemProps.mode} title={t.importMode}>
        <Form.Dropdown.Item
          value="merge"
          title={t.importModeMerge}
          icon={Icon.PlusCircle}
        />
        <Form.Dropdown.Item
          value="replace"
          title={t.importModeReplace}
          icon={Icon.ExclamationMark}
        />
      </Form.Dropdown>
    </Form>
  );
}
