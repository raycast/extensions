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
import { useRef } from "react";
import { FolderSortOrder } from "../types";
import { t } from "../utils/i18n";
import {
  isCustomIconFile,
  prepareCustomFolderIcon,
} from "../utils/iconExtractor";
import { decodeClipboardFilePath } from "../utils/platform";
import {
  createFolder,
  findFirstAvailableSlot,
  getFolders,
  MAX_SHORTCUT_SLOTS,
} from "../utils/storage";

interface CreateFolderFormProps {
  onFolderCreated: () => unknown | Promise<unknown>;
  defaultSlot?: number;
}

interface CreateFolderValues {
  name: string;
  icon: string;
  iconFile: string[];
  previewStyle: string;
  sortBy: string;
  slot: string;
}

/**
 * Form component for creating a new folder using useForm and FormValidation.
 */
export function CreateFolderForm({
  onFolderCreated,
  defaultSlot,
}: CreateFolderFormProps) {
  const { pop } = useNavigation();

  const { handleSubmit, itemProps, setValue } = useForm<CreateFolderValues>({
    async onSubmit(values) {
      try {
        let finalIcon = "";
        if (values.iconFile.length > 0 && values.iconFile[0]) {
          finalIcon = await prepareCustomFolderIcon(values.iconFile[0]);
        }

        const preferredSlot =
          values.slot === "none" ? null : parseInt(values.slot, 10);
        const resolvedPreviewStyle =
          values.previewStyle === "plain" ? "plain" : "auto";
        const resolvedSortBy = (values.sortBy || "manual") as FolderSortOrder;

        const newFolder = await createFolder(
          values.name,
          finalIcon,
          preferredSlot,
          resolvedPreviewStyle,
          values.icon.trim(),
          resolvedSortBy,
        );

        await showToast({
          style: Toast.Style.Success,
          title: t.folderCreatedTitle,
          message: t.folderCreatedMessage(newFolder.name, newFolder.slot),
        });
        await onFolderCreated();
        pop();
      } catch (err) {
        await showFailureToast(err, { title: t.errorTitle });
      }
    },
    validation: {
      name: FormValidation.Required,
    },
    initialValues: {
      name: "",
      icon: "",
      iconFile: [],
      previewStyle: "auto",
      sortBy: "manual",
      slot: defaultSlot ? String(defaultSlot) : "none",
    },
  });

  const hasInitializedSlot = useRef(false);

  const { data: allFolders = [], isLoading } = usePromise(getFolders, [], {
    onData: (folders) => {
      if (!hasInitializedSlot.current && !defaultSlot) {
        hasInitializedSlot.current = true;
        const firstEmpty = findFirstAvailableSlot(folders);
        if (firstEmpty) {
          setValue("slot", String(firstEmpty));
        }
      }
    },
  });

  // Show occupancy status for shortcut slots 1 to 5
  const slotOptions = [
    { value: "none", label: t.noSlot },
    ...Array.from({ length: MAX_SHORTCUT_SLOTS }, (_, idx) => {
      const slotNum = idx + 1;
      const occupyingFolder = allFolders.find((f) => f.slot === slotNum);
      return {
        value: String(slotNum),
        label: occupyingFolder
          ? t.slotOccupied(slotNum, occupyingFolder.name)
          : t.slotAvailable(slotNum),
      };
    }),
  ];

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

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={t.createFolderSubmit}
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
      />
      <Form.Description text={t.folderIconDesc} />

      <Form.Dropdown {...itemProps.previewStyle} title={t.folderPreviewStyle}>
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
