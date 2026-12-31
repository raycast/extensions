import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import fsSync from "fs";
import { useEffect, useMemo, useRef } from "react";
import { AppItem, Folder } from "../types";
import { getInstalledBrowsers } from "../utils/apps";
import {
  parseKeywordList,
  pasteClipboardIcon,
  useSubmitLock,
  validateOptionalIconFiles,
  validateRequiredText,
} from "../utils/formHelpers";
import { t } from "../utils/i18n";
import {
  cacheFaviconAsync,
  prepareCustomFolderIcon,
} from "../utils/iconExtractor";
import {
  getCanonicalPath,
  getItemType,
  isUrlString,
  normalizeUrlInput,
} from "../utils/itemHelpers";
import {
  getCachedLnkTargetSync,
  IS_WINDOWS,
  isLocalAbsolutePath,
  normalizePathKey,
} from "../utils/platform";
import { SHORTCUTS } from "../utils/shortcuts";
import { updateItemInFolder } from "../utils/storage";
import { BrowserDropdown } from "./BrowserDropdown";

interface EditItemFormProps {
  folder: Folder;
  item: AppItem;
  onUpdated: () => unknown | Promise<unknown>;
}

interface EditItemValues {
  name: string;
  url: string;
  keywords: string;
  openWithApp: string;
  excludeFromLaunchAll: boolean;
  iconFile: string[];
}

export function EditItemForm({ folder, item, onUpdated }: EditItemFormProps) {
  const { pop } = useNavigation();
  const { isSubmitting, runLocked } = useSubmitLock();
  const itemType = getItemType(item);
  const syncedBrowserKeyRef = useRef(false);

  const { data: browsers = [], isLoading: isLoadingBrowsers } = usePromise(
    async () => (itemType === "url" ? getInstalledBrowsers() : []),
    [],
  );

  const matchedBrowser = useMemo(() => {
    if (!item.openWithApp) return undefined;
    const savedKey = normalizePathKey(item.openWithApp);
    const savedLnkTarget =
      IS_WINDOWS && /\.lnk$/i.test(item.openWithApp)
        ? getCachedLnkTargetSync(item.openWithApp)?.targetPath
        : undefined;
    const savedTargetKey = savedLnkTarget
      ? normalizePathKey(savedLnkTarget)
      : undefined;
    return browsers.find((b) => {
      const bKey = normalizePathKey(b.path);
      if (bKey === savedKey) return true;
      if (
        !IS_WINDOWS &&
        getCanonicalPath(b.path) === getCanonicalPath(item.openWithApp!)
      ) {
        return true;
      }
      if (savedTargetKey && bKey === savedTargetKey) return true;
      if (IS_WINDOWS && /\.lnk$/i.test(b.path)) {
        const bTarget = getCachedLnkTargetSync(b.path)?.targetPath;
        if (
          bTarget &&
          (normalizePathKey(bTarget) === savedKey ||
            (savedTargetKey && normalizePathKey(bTarget) === savedTargetKey))
        ) {
          return true;
        }
      }
      return false;
    });
  }, [browsers, item.openWithApp]);

  const existingCustomIcon =
    item.customIcon &&
    isLocalAbsolutePath(item.customIcon) &&
    fsSync.existsSync(item.customIcon)
      ? [item.customIcon]
      : [];

  const { handleSubmit, itemProps, setValue } = useForm<EditItemValues>({
    async onSubmit(values) {
      await runLocked(async () => {
        try {
          let nextUrl: string | undefined;
          let isHttpUrl = false;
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
            isHttpUrl = /^https?:\/\//i.test(normalized);
          }

          const finalCustomIcon =
            values.iconFile.length > 0 && values.iconFile[0]
              ? await prepareCustomFolderIcon(values.iconFile[0])
              : "";

          const parsedKeywords = parseKeywordList(values.keywords);

          await updateItemInFolder(folder.id, item.id, {
            name: values.name,
            path: nextUrl,
            customIcon: finalCustomIcon,
            keywords: parsedKeywords,
            excludeFromLaunchAll: values.excludeFromLaunchAll,
            openWithApp:
              itemType === "url"
                ? !isHttpUrl || values.openWithApp === "default"
                  ? ""
                  : values.openWithApp
                : undefined,
          });

          if (!finalCustomIcon && nextUrl && isHttpUrl) {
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
      });
    },
    validation: {
      name: validateRequiredText,
      url: (value) => {
        if (itemType !== "url") return undefined;
        if (!value || !normalizeUrlInput(value)) {
          return t.invalidUrlError;
        }
        return undefined;
      },
      iconFile: validateOptionalIconFiles,
    },
    initialValues: {
      name: item.name,
      url: item.path,
      keywords: (item.keywords ?? [])
        .filter((k) => k !== item.name && k !== item.path)
        .join(", "),
      openWithApp: item.openWithApp || "default",
      excludeFromLaunchAll: Boolean(item.excludeFromLaunchAll),
      iconFile: existingCustomIcon,
    },
  });

  useEffect(() => {
    if (
      !syncedBrowserKeyRef.current &&
      matchedBrowser &&
      matchedBrowser.path !== item.openWithApp
    ) {
      syncedBrowserKeyRef.current = true;
      setValue("openWithApp", matchedBrowser.path);
    }
  }, [matchedBrowser, item.openWithApp, setValue]);

  function handleResetIcon() {
    setValue("iconFile", []);
    void showToast({
      style: Toast.Style.Success,
      title: t.resetItemIconAction,
    });
  }

  const trimmedUrl = itemProps.url.value?.trim() || "";
  const isNonHttpCustomScheme =
    itemType === "url" &&
    isUrlString(trimmedUrl) &&
    !/^https?:\/\//i.test(trimmedUrl);

  return (
    <Form
      isLoading={isSubmitting || isLoadingBrowsers}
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
            shortcut={SHORTCUTS.pastePrimary}
            onAction={() =>
              void pasteClipboardIcon((filePath) =>
                setValue("iconFile", [filePath]),
              )
            }
          />
          <Action
            title={t.resetItemIconAction}
            icon={Icon.RotateAntiClockwise}
            shortcut={SHORTCUTS.resetIcon}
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
        <>
          <Form.TextField
            {...itemProps.url}
            title={t.urlFieldTitle}
            placeholder={t.urlFieldPlaceholder}
          />
          {!isNonHttpCustomScheme && (
            <BrowserDropdown
              dropdownProps={itemProps.openWithApp}
              browsers={browsers}
              savedValue={item.openWithApp}
              matchedBrowser={matchedBrowser}
            />
          )}
        </>
      ) : (
        <Form.Description title={t.itemLocationLabel} text={item.path} />
      )}

      <Form.TextField
        {...itemProps.keywords}
        title={t.itemKeywordsTitle}
        placeholder={t.itemKeywordsPlaceholder}
      />

      <Form.Checkbox
        {...itemProps.excludeFromLaunchAll}
        title={t.excludeFromLaunchAllTitle}
        label={t.excludeFromLaunchAllCheckbox}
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
