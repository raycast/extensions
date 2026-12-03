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
import {
  FormValidation,
  showFailureToast,
  useForm,
  usePromise,
} from "@raycast/utils";
import fsSync from "fs";
import path from "path";
import { useState } from "react";
import { Folder, FolderSortOrder } from "../types";
import { t } from "../utils/i18n";
import {
  isCustomIconFile,
  prepareCustomFolderIcon,
} from "../utils/iconExtractor";
import {
  decodeClipboardFilePath,
  IS_WINDOWS,
  isLocalAbsolutePath,
} from "../utils/platform";
import {
  getFolderEmoji,
  getFolders,
  MAX_SHORTCUT_SLOTS,
  updateFolder,
} from "../utils/storage";

interface EditFolderFormProps {
  folder: Folder;
  onUpdated: () => unknown | Promise<unknown>;
}

interface EditFolderValues {
  name: string;
  icon: string;
  iconFile: string[];
  previewStyle: string;
  sortBy: string;
  slot: string;
}

/**
 * Form component for editing folder settings using useForm and FormValidation.
 */
export function EditFolderForm({ folder, onUpdated }: EditFolderFormProps) {
  const { pop } = useNavigation();
  const hasExistingImageIcon = isCustomIconFile(folder.icon);
  const isAbsoluteExistingFile = Boolean(
    hasExistingImageIcon &&
    isLocalAbsolutePath(folder.icon) &&
    folder.icon &&
    fsSync.existsSync(folder.icon),
  );

  const [keepBuiltinAsset, setKeepBuiltinAsset] = useState<boolean>(
    Boolean(hasExistingImageIcon && !isLocalAbsolutePath(folder.icon)),
  );

  const { handleSubmit, itemProps } = useForm<EditFolderValues>({
    async onSubmit(values) {
      try {
        const assignedSlot =
          values.slot === "none" ? null : parseInt(values.slot, 10);
        const resolvedPreviewStyle =
          values.previewStyle === "plain" ? "plain" : "auto";

        let finalIcon = "";
        if (values.iconFile.length > 0 && values.iconFile[0]) {
          finalIcon = await prepareCustomFolderIcon(values.iconFile[0]);
        } else if (
          keepBuiltinAsset &&
          folder.icon &&
          isCustomIconFile(folder.icon)
        ) {
          finalIcon = folder.icon;
        }

        await updateFolder(folder.id, {
          name: values.name,
          icon: finalIcon,
          emoji: values.icon.trim(),
          slot: assignedSlot,
          previewStyle: resolvedPreviewStyle,
          sortBy: (values.sortBy || "manual") as FolderSortOrder,
        });

        await showToast({
          style: Toast.Style.Success,
          title: t.folderUpdatedTitle,
          message: t.folderUpdatedMessage(values.name),
        });
        await onUpdated();
        pop();
      } catch (err) {
        await showFailureToast(err, { title: t.errorTitle });
      }
    },
    validation: {
      name: FormValidation.Required,
    },
    initialValues: {
      name: folder.name,
      icon: getFolderEmoji(folder),
      iconFile: isAbsoluteExistingFile && folder.icon ? [folder.icon] : [],
      previewStyle:
        folder.previewStyle ||
        (folder.icon === "default_folder.png" ? "plain" : "auto"),
      sortBy: folder.sortBy || "manual",
      slot: folder.slot ? String(folder.slot) : "none",
    },
  });

  const { data: allFolders = [], isLoading } = usePromise(getFolders);

  function handleResetIcon() {
    itemProps.iconFile.onChange?.([]);
    itemProps.previewStyle.onChange?.("auto");
    setKeepBuiltinAsset(false);
    showToast({
      style: Toast.Style.Success,
      title: t.resetToDefaultIcon,
    });
  }

  /**
   * Reads a copied image file or file path from the clipboard without opening a Finder dialog,
   * avoiding Raycast Pop-to-Root window dismissal issues.
   */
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
        setKeepBuiltinAsset(false);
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

  // Show occupancy status for shortcut slots 1 to 5
  const slotOptions = [
    { value: "none", label: t.noSlot },
    ...Array.from({ length: MAX_SHORTCUT_SLOTS }, (_, idx) => {
      const slotNum = idx + 1;
      const occupyingFolder = allFolders.find((f) => f.slot === slotNum);
      let label = t.slotAvailable(slotNum);
      if (occupyingFolder) {
        label =
          occupyingFolder.id === folder.id
            ? t.slotCurrent(slotNum)
            : t.slotOccupied(slotNum, occupyingFolder.name);
      }
      return {
        value: String(slotNum),
        label,
      };
    }),
  ];

  return (
    <Form
      isLoading={isLoading}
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
            title={t.resetToDefaultIcon}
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
          keepBuiltinAsset && folder.icon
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
          if (prevVal !== undefined && val !== prevVal) {
            itemProps.iconFile.onChange?.([]);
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
        <Form.Dropdown.Item
          value="manual"
          title={t.sortManual}
          icon={Icon.List}
        />
        <Form.Dropdown.Item
          value="mostUsed"
          title={t.sortMostUsed}
          icon={Icon.Star}
        />
        <Form.Dropdown.Item
          value="recent"
          title={t.sortRecent}
          icon={Icon.Clock}
        />
        <Form.Dropdown.Item
          value="alphabetical"
          title={t.sortAlphabetical}
          icon={Icon.Text}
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
