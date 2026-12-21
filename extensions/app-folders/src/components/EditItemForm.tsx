import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import fsSync from "fs";
import path from "path";
import { AppItem, Folder } from "../types";
import { t } from "../utils/i18n";
import {
  cacheFaviconAsync,
  isCustomIconFile,
  prepareCustomFolderIcon,
} from "../utils/iconExtractor";
import { getItemType, normalizeUrlInput } from "../utils/itemHelpers";
import {
  decodeClipboardFilePath,
  isLocalAbsolutePath,
} from "../utils/platform";
import { updateItemInFolder } from "../utils/storage";

interface EditItemFormProps {
  folder: Folder;
  item: AppItem;
  onUpdated: () => unknown | Promise<unknown>;
}

interface EditItemValues {
  name: string;
  url: string;
  iconFile: string[];
}

/**
 * Form for editing the display name, URL (for URL items), and custom icon of an item in a folder.
 */
export function EditItemForm({ folder, item, onUpdated }: EditItemFormProps) {
  const { pop } = useNavigation();
  const itemType = getItemType(item);
  const existingCustomIcon =
    item.customIcon &&
    isLocalAbsolutePath(item.customIcon) &&
    fsSync.existsSync(item.customIcon)
      ? [item.customIcon]
      : [];

  const { handleSubmit, itemProps } = useForm<EditItemValues>({
    async onSubmit(values) {
      try {
        let nextUrl: string | undefined;
        if (itemType === "url") {
          const normalized = normalizeUrlInput(values.url);
          if (!normalized) {
            await showToast({
              style: Toast.Style.Failure,
              title: t.invalidUrlError,
            });
            return;
          }
          nextUrl = normalized;
        }

        const finalCustomIcon =
          values.iconFile.length > 0 && values.iconFile[0]
            ? await prepareCustomFolderIcon(values.iconFile[0])
            : "";

        await updateItemInFolder(folder.id, item.id, {
          name: values.name,
          path: nextUrl,
          customIcon: finalCustomIcon,
        });

        if (!finalCustomIcon && nextUrl && /^https?:\/\//i.test(nextUrl)) {
          void cacheFaviconAsync(nextUrl);
        }
        await showToast({
          style: Toast.Style.Success,
          title: t.folderUpdatedTitle,
          message: t.folderUpdatedMessage(values.name.trim()),
        });
        await onUpdated();
        pop();
      } catch (err) {
        await showFailureToast(err, { title: t.errorTitle });
      }
    },
    validation: {
      name: FormValidation.Required,
      url: (value) => {
        if (itemType !== "url") return undefined;
        if (!value || !normalizeUrlInput(value)) {
          return t.invalidUrlError;
        }
        return undefined;
      },
    },
    initialValues: {
      name: item.name,
      url: item.path,
      iconFile: existingCustomIcon,
    },
  });

  async function handlePasteIconFromClipboard() {
    try {
      const clip = await Clipboard.read();
      const rawCandidate = clip.file || clip.text?.trim() || "";
      const decodedPath = decodeClipboardFilePath(rawCandidate);

      if (
        decodedPath &&
        fsSync.existsSync(decodedPath) &&
        isCustomIconFile(decodedPath)
      ) {
        itemProps.iconFile.onChange?.([decodedPath]);
        await showToast({
          style: Toast.Style.Success,
          title: "Icon Loaded from Clipboard",
          message: path.basename(decodedPath),
        });
      } else {
        await showToast({
          style: Toast.Style.Failure,
          title: "No Valid Image Found in Clipboard",
          message: t.noValidClipboardImageMessage,
        });
      }
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  function handleResetIcon() {
    itemProps.iconFile.onChange?.([]);
    showToast({
      style: Toast.Style.Success,
      title: t.resetItemIconAction,
    });
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={t.saveSettingsSubmit}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
          <Action
            title={t.pasteIconAction}
            icon={Icon.Clipboard}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "v" },
              Windows: { modifiers: ["ctrl", "shift"], key: "v" },
            }}
            onAction={handlePasteIconFromClipboard}
          />
          <Action
            title={t.resetItemIconAction}
            icon={Icon.RotateAntiClockwise}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "r" },
              Windows: { modifiers: ["ctrl", "shift"], key: "r" },
            }}
            onAction={handleResetIcon}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.name}
        title={t.itemNameFieldTitle}
        placeholder={t.itemNameFieldPlaceholder}
      />

      {itemType === "url" ? (
        <Form.TextField
          {...itemProps.url}
          title={t.urlFieldTitle}
          placeholder={t.urlFieldPlaceholder}
        />
      ) : (
        <Form.Description title={t.itemLocationLabel} text={item.path} />
      )}

      <Form.FilePicker
        {...itemProps.iconFile}
        title={t.itemCustomIconTitle}
        canChooseFiles
        canChooseDirectories={false}
        allowMultipleSelection={false}
      />
      <Form.Description text={t.itemCustomIconDesc} />
    </Form>
  );
}
