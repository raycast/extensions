import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  showInFinder,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import fsSync from "fs";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { Folder } from "../types";
import { sanitizeBackupFileName, useSubmitLock } from "../utils/formHelpers";
import { t } from "../utils/i18n";
import { writeFileAtomic } from "../utils/platform";
import { serializeFoldersBackup } from "../utils/storage";

interface ExportBackupFormProps {
  folders: Folder[];
}

interface ExportBackupValues {
  destinationDir: string[];
  fileName: string;
}

function getDefaultExportDir(): string {
  const downloads = path.join(os.homedir(), "Downloads");
  return fsSync.existsSync(downloads) ? downloads : os.homedir();
}

function getDefaultBackupFileName(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `app-folders-backup-${yyyy}-${mm}-${dd}.json`;
}

export function ExportBackupForm({ folders }: ExportBackupFormProps) {
  const { pop } = useNavigation();
  const { isSubmitting, runLocked } = useSubmitLock();

  const { handleSubmit, itemProps } = useForm<ExportBackupValues>({
    async onSubmit(values) {
      await runLocked(async () => {
        try {
          const dir = values.destinationDir[0]?.trim();
          if (!dir) {
            await showToast({
              style: Toast.Style.Failure,
              title: t.exportFileInvalidDir,
            });
            return;
          }
          const stat = await fs.stat(dir).catch(() => null);
          if (!stat || !stat.isDirectory()) {
            await showToast({
              style: Toast.Style.Failure,
              title: t.exportFileInvalidDir,
            });
            return;
          }

          const safeName = sanitizeBackupFileName(values.fileName);
          if (!safeName) {
            await showToast({
              style: Toast.Style.Failure,
              title: t.invalidBackupFileNameError,
            });
            return;
          }

          const payload = serializeFoldersBackup(folders);

          const fullPath = path.join(dir, safeName);
          if (fsSync.existsSync(fullPath)) {
            const confirmed = await confirmAlert({
              title: t.overwriteBackupConfirmTitle(safeName),
              message: t.overwriteBackupConfirmMessage,
              primaryAction: {
                title: t.overwrite,
                style: Alert.ActionStyle.Destructive,
              },
            });
            if (!confirmed) return;
          }

          await writeFileAtomic(fullPath, payload);

          await showToast({
            style: Toast.Style.Success,
            title: t.exportFileSuccessTitle,
            message: t.exportFileSuccessMessage(safeName),
            primaryAction: {
              title: t.showInFileManager,
              onAction: () => {
                void showInFinder(fullPath);
              },
            },
          });
          pop();
        } catch (err) {
          await showFailureToast(err, { title: t.errorTitle });
        }
      });
    },
    validation: {
      destinationDir: (value) =>
        value && value.length > 0 && value[0]?.trim()
          ? undefined
          : t.exportFileInvalidDir,
      fileName: (value) =>
        value && sanitizeBackupFileName(value)
          ? undefined
          : t.invalidBackupFileNameError,
    },
    initialValues: {
      destinationDir: [getDefaultExportDir()],
      fileName: getDefaultBackupFileName(),
    },
  });

  return (
    <Form
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={t.exportFileSubmit}
            icon={Icon.Download}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        {...itemProps.destinationDir}
        title={t.exportFileDirTitle}
        canChooseFiles={false}
        canChooseDirectories={true}
        allowMultipleSelection={false}
      />
      <Form.TextField
        {...itemProps.fileName}
        title={t.exportFileNameTitle}
        placeholder={getDefaultBackupFileName()}
      />
    </Form>
  );
}
