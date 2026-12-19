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
import { showFailureToast, useForm } from "@raycast/utils";
import fsSync from "fs";
import path from "path";
import { AppItem, Folder } from "../types";
import { t } from "../utils/i18n";
import {
  cacheFaviconAsync,
  isCustomIconFile,
  prepareCustomFolderIcon,
} from "../utils/iconExtractor";
import { deriveUrlDisplayName, normalizeUrlInput } from "../utils/itemHelpers";
import { decodeClipboardFilePath } from "../utils/platform";
import { addAppToFolder } from "../utils/storage";

interface AddUrlFormProps {
  folder: Folder;
  onItemAdded: (item: AppItem) => unknown | Promise<unknown>;
}

interface AddUrlValues {
  url: string;
  name: string;
  iconFile: string[];
}

/**
 * Form for adding a website URL or custom-scheme deeplink to a folder.
 */
export function AddUrlForm({ folder, onItemAdded }: AddUrlFormProps) {
  const { pop } = useNavigation();

  const { handleSubmit, itemProps } = useForm<AddUrlValues>({
    async onSubmit(values) {
      try {
        const normalizedUrl = normalizeUrlInput(values.url);
        if (!normalizedUrl) {
          await showToast({
            style: Toast.Style.Failure,
            title: t.invalidUrlError,
          });
          return;
        }

        const displayName =
          values.name.trim() || deriveUrlDisplayName(normalizedUrl);
        const customIcon =
          values.iconFile.length > 0 && values.iconFile[0]
            ? await prepareCustomFolderIcon(values.iconFile[0])
            : undefined;
        const item: AppItem = {
          id: normalizedUrl,
          name: displayName,
          path: normalizedUrl,
          type: "url",
          customIcon,
          keywords: [displayName, normalizedUrl],
        };

        const added = await addAppToFolder(folder.id, item);
        if (!added) {
          await showToast({
            style: Toast.Style.Failure,
            title: t.duplicateItemUrlError,
          });
          return;
        }
        if (!customIcon && /^https?:\/\//i.test(normalizedUrl)) {
          void cacheFaviconAsync(normalizedUrl);
        }
        await onItemAdded(item);
        await showToast({
          style: Toast.Style.Success,
          title: t.appAddedTitle,
          message: t.appAddedMessage(displayName, folder.name),
        });
        pop();
      } catch (err) {
        await showFailureToast(err, { title: t.errorTitle });
      }
    },
    validation: {
      url: (value) => {
        if (!value || !normalizeUrlInput(value)) {
          return t.invalidUrlError;
        }
        return undefined;
      },
    },
    initialValues: {
      url: "",
      name: "",
      iconFile: [],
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

  async function handlePasteUrlFromClipboard() {
    try {
      const text = (await Clipboard.readText())?.trim() || "";
      const normalized = normalizeUrlInput(text);
      if (normalized) {
        itemProps.url.onChange?.(normalized);
        if (!itemProps.name.value?.trim()) {
          itemProps.name.onChange?.(deriveUrlDisplayName(normalized));
        }
        await showToast({
          style: Toast.Style.Success,
          title: "URL Loaded from Clipboard",
          message: normalized,
        });
      } else {
        await showToast({
          style: Toast.Style.Failure,
          title: t.invalidUrlError,
        });
      }
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={t.addUrlSubmit}
            icon={Icon.Globe}
            onSubmit={handleSubmit}
          />
          <Action
            title={t.pasteUrlAction}
            icon={Icon.Clipboard}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "v" },
              Windows: { modifiers: ["ctrl", "shift"], key: "v" },
            }}
            onAction={handlePasteUrlFromClipboard}
          />
          <Action
            title={t.pasteIconAction}
            icon={Icon.Image}
            shortcut={{
              macOS: { modifiers: ["opt", "cmd"], key: "v" },
              Windows: { modifiers: ["ctrl", "alt"], key: "v" },
            }}
            onAction={handlePasteIconFromClipboard}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.url}
        title={t.urlFieldTitle}
        placeholder={t.urlFieldPlaceholder}
      />
      <Form.TextField
        {...itemProps.name}
        title={t.urlNameFieldTitle}
        placeholder={t.urlNameFieldPlaceholder}
      />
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
