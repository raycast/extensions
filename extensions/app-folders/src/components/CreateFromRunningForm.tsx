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
import { useMemo, useRef } from "react";
import { AppItem } from "../types";
import { getRunningAppItems, isWindowsProfileShortcut } from "../utils/apps";
import {
  buildSlotOptions,
  useSubmitLock,
  validateRequiredText,
} from "../utils/formHelpers";
import { t } from "../utils/i18n";
import { getLocalAppFallbackIcon } from "../utils/iconExtractor";
import {
  createFolder,
  findFirstAvailableSlot,
  getFolders,
  MAX_SHORTCUT_SLOTS,
} from "../utils/storage";

interface CreateFromRunningFormProps {
  onFolderCreated: () => unknown | Promise<unknown>;
}

interface CreateFromRunningValues {
  name: string;
  selectedPaths: string[];
  emoji: string;
  slot: string;
}

export function CreateFromRunningForm({
  onFolderCreated,
}: CreateFromRunningFormProps) {
  const { pop } = useNavigation();
  const { isSubmitting, runLocked } = useSubmitLock();
  const hasInitializedSlot = useRef(false);
  const hasInitializedApps = useRef(false);
  const userEditedSelectionRef = useRef(false);
  const runningAppMapRef = useRef<Map<string, AppItem>>(new Map());

  const { handleSubmit, itemProps, setValue } =
    useForm<CreateFromRunningValues>({
      async onSubmit(values) {
        await runLocked(async () => {
          try {
            const selectedApps: AppItem[] = [];
            for (const p of values.selectedPaths) {
              const match = runningAppMapRef.current.get(p);
              if (match) {
                selectedApps.push(match);
              }
            }

            if (selectedApps.length === 0) {
              await showToast({
                style: Toast.Style.Failure,
                title: t.selectAtLeastOneRunningApp,
              });
              return;
            }

            const preferredSlot =
              values.slot === "none" ? null : parseInt(values.slot, 10);
            const newFolder = await createFolder(
              values.name,
              "",
              preferredSlot,
              "auto",
              values.emoji.trim(),
              "manual",
              "grid",
              selectedApps,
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
        });
      },
      validation: {
        name: validateRequiredText,
      },
      initialValues: {
        name: "",
        selectedPaths: [],
        emoji: "",
        slot: "none",
      },
    });

  const { data: runningApps = [], isLoading: isLoadingRunning } = usePromise(
    getRunningAppItems,
    [],
    {
      onData: (apps) => {
        if (!hasInitializedApps.current && !userEditedSelectionRef.current) {
          hasInitializedApps.current = true;
          setValue(
            "selectedPaths",
            apps
              .filter((a) => !isWindowsProfileShortcut(a.path))
              .map((a) => a.path),
          );
        }
      },
    },
  );

  const { data: allFolders = [], isLoading: isLoadingFolders } = usePromise(
    getFolders,
    [],
    {
      onData: (folders) => {
        if (!hasInitializedSlot.current) {
          hasInitializedSlot.current = true;
          const firstEmpty = findFirstAvailableSlot(folders);
          if (firstEmpty) {
            setValue("slot", String(firstEmpty));
          }
        }
      },
    },
  );

  const runningAppMap = useMemo(() => {
    const map = new Map<string, AppItem>();
    for (const app of runningApps) {
      map.set(app.path, app);
    }
    return map;
  }, [runningApps]);
  runningAppMapRef.current = runningAppMap;

  const slotOptions = buildSlotOptions(
    allFolders,
    undefined,
    MAX_SHORTCUT_SLOTS,
  );

  return (
    <Form
      navigationTitle={t.createFromRunningTitle}
      isLoading={isSubmitting || isLoadingRunning || isLoadingFolders}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={t.createFolderSubmit}
            icon={Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.name}
        title={t.folderName}
        placeholder={t.createFromRunningPlaceholder}
      />

      {!isLoadingRunning && runningApps.length === 0 ? (
        <Form.Description text={t.noRunningAppsToSnapshot} />
      ) : (
        <>
          <Form.TagPicker
            {...itemProps.selectedPaths}
            title={t.runningAppsFieldTitle}
            onChange={(values) => {
              userEditedSelectionRef.current = true;
              itemProps.selectedPaths.onChange?.(values);
            }}
          >
            {runningApps.map((app) => (
              <Form.TagPicker.Item
                key={app.path}
                value={app.path}
                title={app.name}
                icon={getLocalAppFallbackIcon(app.path)}
              />
            ))}
          </Form.TagPicker>
          <Form.Description text={t.runningAppsFieldDesc} />
        </>
      )}

      <Form.TextField
        {...itemProps.emoji}
        title={t.folderIconEmoji}
        placeholder={t.folderIconEmojiPlaceholder}
        info={t.folderIconEmojiInfo}
      />

      <Form.Dropdown {...itemProps.slot} title={t.shortcutSlot}>
        {slotOptions.map((opt) => (
          <Form.Dropdown.Item
            key={opt.value}
            value={opt.value}
            title={opt.label}
          />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
