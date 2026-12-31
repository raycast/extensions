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
import { useRef, useState } from "react";
import { Folder, FolderSortOrder, FolderViewMode } from "../types";
import {
  buildSlotOptions,
  pasteClipboardIcon,
  useSubmitLock,
  validateOptionalIconFiles,
  validateRequiredText,
} from "../utils/formHelpers";
import { t } from "../utils/i18n";
import {
  isCustomIconFile,
  prepareCustomFolderIcon,
} from "../utils/iconExtractor";
import { SORT_ORDER_OPTIONS } from "../utils/itemHelpers";
import { IS_WINDOWS, isLocalAbsolutePath } from "../utils/platform";
import { SHORTCUTS } from "../utils/shortcuts";
import {
  createFolder,
  findFirstAvailableSlot,
  getFolderEmoji,
  getFolders,
  MAX_SHORTCUT_SLOTS,
  updateFolder,
} from "../utils/storage";

interface FolderFormProps {
  folder?: Folder;
  defaultSlot?: number;
  onSaved: () => unknown | Promise<unknown>;
}

interface FolderFormValues {
  name: string;
  icon: string;
  iconFile: string[];
  previewStyle: string;
  sortBy: string;
  viewMode: string;
  slot: string;
}

export function FolderForm({ folder, defaultSlot, onSaved }: FolderFormProps) {
  const { pop } = useNavigation();
  const { isSubmitting, runLocked } = useSubmitLock();
  const isEdit = Boolean(folder);
  const hasInitializedSlot = useRef(false);

  const hasExistingImageIcon = Boolean(folder && isCustomIconFile(folder.icon));
  const isAbsoluteExistingFile = Boolean(
    folder &&
    hasExistingImageIcon &&
    isLocalAbsolutePath(folder.icon) &&
    folder.icon &&
    fsSync.existsSync(folder.icon),
  );

  const [keepBuiltinAsset, setKeepBuiltinAsset] = useState<boolean>(
    Boolean(
      folder && hasExistingImageIcon && !isLocalAbsolutePath(folder.icon),
    ),
  );

  const { handleSubmit, itemProps, setValue } = useForm<FolderFormValues>({
    async onSubmit(values) {
      await runLocked(async () => {
        try {
          let finalIcon = "";
          if (values.iconFile.length > 0 && values.iconFile[0]) {
            finalIcon = await prepareCustomFolderIcon(values.iconFile[0]);
          } else if (
            folder &&
            keepBuiltinAsset &&
            folder.icon &&
            isCustomIconFile(folder.icon)
          ) {
            finalIcon = folder.icon;
          }

          const slotVal =
            values.slot === "none" ? null : parseInt(values.slot, 10);
          const previewStyle =
            values.previewStyle === "plain" ? "plain" : "auto";
          const sortBy = (values.sortBy || "manual") as FolderSortOrder;
          const viewMode: FolderViewMode =
            values.viewMode === "list" ? "list" : "grid";

          if (folder) {
            await updateFolder(folder.id, {
              name: values.name,
              icon: finalIcon,
              emoji: values.icon.trim(),
              slot: slotVal,
              previewStyle,
              sortBy,
              viewMode,
            });
            await showToast({
              style: Toast.Style.Success,
              title: t.folderUpdatedTitle,
              message: t.folderUpdatedMessage(values.name.trim()),
            });
          } else {
            const newFolder = await createFolder(
              values.name,
              finalIcon,
              slotVal,
              previewStyle,
              values.icon.trim(),
              sortBy,
              viewMode,
            );
            await showToast({
              style: Toast.Style.Success,
              title: t.folderCreatedTitle,
              message: t.folderCreatedMessage(newFolder.name, newFolder.slot),
            });
          }

          await onSaved();
          pop();
        } catch (err) {
          await showFailureToast(err, { title: t.errorTitle });
        }
      });
    },
    validation: {
      name: validateRequiredText,
      iconFile: validateOptionalIconFiles,
    },
    initialValues: {
      name: folder?.name ?? "",
      icon: folder ? getFolderEmoji(folder) : "",
      iconFile:
        folder && isAbsoluteExistingFile && folder.icon ? [folder.icon] : [],
      previewStyle: folder
        ? folder.previewStyle ||
          (folder.icon === "default_folder.png" ? "plain" : "auto")
        : "auto",
      sortBy: folder?.sortBy || "manual",
      viewMode: folder?.viewMode || "grid",
      slot: folder?.slot
        ? String(folder.slot)
        : defaultSlot
          ? String(defaultSlot)
          : "none",
    },
  });

  const { data: allFolders = [], isLoading } = usePromise(getFolders, [], {
    onData: (folders) => {
      if (!isEdit && !hasInitializedSlot.current && !defaultSlot) {
        hasInitializedSlot.current = true;
        const firstEmpty = findFirstAvailableSlot(folders);
        if (firstEmpty) {
          setValue("slot", String(firstEmpty));
        }
      }
    },
  });

  const slotOptions = buildSlotOptions(
    allFolders,
    folder?.id,
    MAX_SHORTCUT_SLOTS,
  );

  function handleResetIcon() {
    setValue("iconFile", []);
    setValue("previewStyle", "auto");
    setKeepBuiltinAsset(false);
    void showToast({
      style: Toast.Style.Success,
      title: t.resetToDefaultIcon,
    });
  }

  return (
    <Form
      isLoading={isSubmitting || isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={isEdit ? t.saveSettingsSubmit : t.createFolderSubmit}
            icon={isEdit ? Icon.Check : Icon.Plus}
            onSubmit={handleSubmit}
          />
          <Action
            title={t.pasteIconAction}
            icon={Icon.Clipboard}
            shortcut={SHORTCUTS.pastePrimary}
            onAction={() =>
              void pasteClipboardIcon((filePath) => {
                setValue("iconFile", [filePath]);
                setKeepBuiltinAsset(false);
              })
            }
          />
          {isEdit && (
            <Action
              title={t.resetToDefaultIcon}
              icon={Icon.RotateAntiClockwise}
              shortcut={SHORTCUTS.resetIcon}
              onAction={handleResetIcon}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.name}
        title={t.folderName}
        placeholder={t.folderNamePlaceholder}
      />
      <Form.FilePicker
        {...itemProps.iconFile}
        title={t.folderIcon}
        canChooseFiles
        canChooseDirectories={false}
        allowMultipleSelection={false}
        onChange={(files) => {
          itemProps.iconFile.onChange?.(files);
          if (files.length > 0) {
            setKeepBuiltinAsset(false);
          }
        }}
      />
      <Form.Description
        text={
          isEdit && keepBuiltinAsset && folder?.icon
            ? `${t.folderIconDesc} (Currently using preset "${folder.icon}" — press ${IS_WINDOWS ? "Ctrl+Shift+R" : "⇧⌘R"} to reset.)`
            : t.folderIconDesc
        }
      />
      <Form.Dropdown
        {...itemProps.previewStyle}
        title={t.folderPreviewStyle}
        onChange={(val) => {
          const prevVal = itemProps.previewStyle.value;
          itemProps.previewStyle.onChange?.(val);
          if (isEdit && prevVal !== undefined && val !== prevVal) {
            setValue("iconFile", []);
            setKeepBuiltinAsset(false);
          }
        }}
      >
        <Form.Dropdown.Item
          value="auto"
          title={t.previewStyleAuto}
          icon={Icon.Eye}
        />
        <Form.Dropdown.Item
          value="plain"
          title={t.previewStylePlain}
          icon={Icon.Folder}
        />
      </Form.Dropdown>
      <Form.Description text={t.folderPreviewStyleDesc} />
      <Form.TextField
        {...itemProps.icon}
        title={t.folderIconEmoji}
        placeholder={t.folderIconEmojiPlaceholder}
        info={t.folderIconEmojiInfo}
      />
      <Form.Dropdown {...itemProps.sortBy} title={t.sortItemsBy}>
        {SORT_ORDER_OPTIONS.map((opt) => (
          <Form.Dropdown.Item
            key={opt.value}
            value={opt.value}
            title={opt.title}
            icon={opt.icon}
          />
        ))}
      </Form.Dropdown>
      <Form.Dropdown {...itemProps.viewMode} title={t.folderViewModeTitle}>
        <Form.Dropdown.Item
          value="grid"
          title={t.viewModeGrid}
          icon={Icon.AppWindowGrid3x3}
        />
        <Form.Dropdown.Item
          value="list"
          title={t.viewModeList}
          icon={Icon.List}
        />
      </Form.Dropdown>
      <Form.Dropdown {...itemProps.slot} title={t.shortcutSlot}>
        {slotOptions.map((opt) => (
          <Form.Dropdown.Item
            key={opt.value}
            value={opt.value}
            title={opt.label}
          />
        ))}
      </Form.Dropdown>
      <Form.Description text={t.slotDesc} />
    </Form>
  );
}
