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
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { AppItem, Folder } from "../types";
import { getInstalledBrowsers } from "../utils/apps";
import {
  parseKeywordList,
  pasteClipboardIcon,
  useSubmitLock,
  validateOptionalIconFiles,
} from "../utils/formHelpers";
import { t } from "../utils/i18n";
import {
  cacheFaviconAsync,
  prepareCustomFolderIcon,
} from "../utils/iconExtractor";
import {
  deriveUrlDisplayName,
  isUrlString,
  normalizeUrlInput,
} from "../utils/itemHelpers";
import { SHORTCUTS } from "../utils/shortcuts";
import { addAppToFolder } from "../utils/storage";
import { BrowserDropdown } from "./BrowserDropdown";

interface AddUrlFormProps {
  folder: Folder;
  onItemAdded: (item: AppItem) => unknown | Promise<unknown>;
}

interface AddUrlValues {
  url: string;
  name: string;
  openWithApp: string;
  keywords: string;
  iconFile: string[];
}

export function AddUrlForm({ folder, onItemAdded }: AddUrlFormProps) {
  const { pop } = useNavigation();
  const { isSubmitting, runLocked } = useSubmitLock();
  const { data: browsers = [], isLoading: isLoadingBrowsers } =
    usePromise(getInstalledBrowsers);

  const { handleSubmit, itemProps, setValue } = useForm<AddUrlValues>({
    async onSubmit(values) {
      await runLocked(async () => {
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
          const isHttpUrl = /^https?:\/\//i.test(normalizedUrl);
          const extraKeywords = parseKeywordList(values.keywords);
          const item: AppItem = {
            id: normalizedUrl,
            name: displayName,
            path: normalizedUrl,
            type: "url",
            customIcon,
            openWithApp:
              isHttpUrl &&
              values.openWithApp &&
              values.openWithApp !== "default"
                ? values.openWithApp
                : undefined,
            keywords: Array.from(
              new Set([displayName, normalizedUrl, ...extraKeywords]),
            ).slice(0, 30),
          };

          const added = await addAppToFolder(folder.id, item);
          if (!added) {
            await showToast({
              style: Toast.Style.Failure,
              title: t.duplicateItemUrlError,
            });
            return;
          }
          if (!customIcon && isHttpUrl) {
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
      });
    },
    validation: {
      url: (value) => {
        if (!value || !normalizeUrlInput(value)) {
          return t.invalidUrlError;
        }
        return undefined;
      },
      iconFile: validateOptionalIconFiles,
    },
    initialValues: {
      url: "",
      name: "",
      openWithApp: "default",
      keywords: "",
      iconFile: [],
    },
  });

  async function handlePasteUrlFromClipboard() {
    try {
      const text = (await Clipboard.readText())?.trim() || "";
      const normalized = normalizeUrlInput(text);
      if (normalized) {
        setValue("url", normalized);
        if (!itemProps.name.value?.trim()) {
          setValue("name", deriveUrlDisplayName(normalized));
        }
        await showToast({
          style: Toast.Style.Success,
          title: t.urlAutoFilledToast,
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

  const trimmedUrl = itemProps.url.value?.trim() || "";
  const isNonHttpCustomScheme =
    isUrlString(trimmedUrl) && !/^https?:\/\//i.test(trimmedUrl);

  return (
    <Form
      isLoading={isSubmitting || isLoadingBrowsers}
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
            shortcut={SHORTCUTS.pastePrimary}
            onAction={handlePasteUrlFromClipboard}
          />
          <Action
            title={t.pasteIconAction}
            icon={Icon.Image}
            shortcut={SHORTCUTS.pasteSecondary}
            onAction={() =>
              void pasteClipboardIcon((filePath) =>
                setValue("iconFile", [filePath]),
              )
            }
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
      {!isNonHttpCustomScheme && (
        <BrowserDropdown
          dropdownProps={itemProps.openWithApp}
          browsers={browsers}
          description={t.openWithBrowserDesc}
        />
      )}
      <Form.TextField
        {...itemProps.keywords}
        title={t.itemKeywordsTitle}
        placeholder={t.itemKeywordsPlaceholder}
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
