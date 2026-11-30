import {
  Action,
  ActionPanel,
  Clipboard,
  Color,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import fsSync from "fs";
import path from "path";
import { useEffect, useMemo, useState } from "react";
import { AppItem, Folder } from "../types";
import { getCachedInstalledAppsSync, scanInstalledApps } from "../utils/apps";
import { t } from "../utils/i18n";
import {
  getHighResAppIcon,
  isCustomIconFile,
  prepareCustomFolderIcon,
  resolveItemCustomIconSource,
} from "../utils/iconExtractor";
import { getItemType, isItemMissing } from "../utils/itemHelpers";
import { addAppToFolder, removeAppFromFolder } from "../utils/storage";
import { AddUrlForm } from "./AddUrlForm";

interface AddCustomAppFormProps {
  folder: Folder;
  onAppsAdded: (addedApps: AppItem[]) => unknown | Promise<unknown>;
}

export function AddCustomAppForm({
  folder,
  onAppsAdded,
}: AddCustomAppFormProps) {
  const { pop } = useNavigation();

  const { handleSubmit, itemProps } = useForm<{
    appFiles: string[];
    customName: string;
    iconFile: string[];
  }>({
    async onSubmit(values) {
      try {
        const selectedPaths = values.appFiles || [];
        const validApps: AppItem[] = [];

        const preparedCustomIcon =
          values.iconFile.length > 0 && values.iconFile[0]
            ? await prepareCustomFolderIcon(values.iconFile[0])
            : undefined;

        for (const rawPath of selectedPaths) {
          const trimmed = rawPath.trim();
          if (!trimmed || !fsSync.existsSync(trimmed)) {
            continue;
          }
          const isApp = trimmed.toLowerCase().endsWith(".app");
          let isDir = false;
          if (!isApp) {
            try {
              isDir = fsSync.statSync(trimmed).isDirectory();
            } catch {
              isDir = false;
            }
          }
          if (!isApp && !isDir) {
            continue;
          }
          const defaultName = isApp
            ? path.basename(trimmed).replace(/\.app$/i, "")
            : path.basename(trimmed) || trimmed;
          validApps.push({
            id: trimmed,
            name: defaultName,
            path: trimmed,
            type: isApp ? "app" : "folder",
            customIcon: preparedCustomIcon,
            keywords: [defaultName],
          });
        }

        if (validApps.length === 1 && values.customName.trim()) {
          const custom = values.customName.trim();
          validApps[0] = {
            ...validApps[0],
            name: custom,
            keywords: Array.from(
              new Set([custom, ...(validApps[0].keywords ?? [])]),
            ),
          };
        }

        if (validApps.length === 0) {
          await showToast({
            style: Toast.Style.Failure,
            title: t.invalidAppBundleTitle,
            message: t.invalidAppBundleMessage,
          });
          return;
        }

        for (const app of validApps) {
          if (app.type === "app") {
            void getHighResAppIcon(app.path);
          }
          await addAppToFolder(folder.id, app);
        }

        await onAppsAdded(validApps);
        await showToast({
          style: Toast.Style.Success,
          title: t.appAddedTitle,
          message: t.appAddedMessage(
            validApps.map((a) => a.name).join(", "),
            folder.name,
          ),
        });
        pop();
      } catch (err) {
        await showFailureToast(err, { title: t.errorTitle });
      }
    },
    initialValues: {
      appFiles: [],
      customName: "",
      iconFile: [],
    },
  });

  async function handlePasteIconFromClipboard() {
    try {
      const clip = await Clipboard.read();
      const rawCandidate = clip.file || clip.text?.trim() || "";
      const decodedPath = rawCandidate.startsWith("file://")
        ? decodeURIComponent(rawCandidate.replace(/^file:\/\//, ""))
        : rawCandidate;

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
          message: "Copy an image file in Finder (⌘C) and try again.",
        });
      }
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  async function handlePasteAppFromClipboard() {
    try {
      const clip = await Clipboard.read();
      const rawCandidate = clip.file || clip.text?.trim() || "";
      const decodedPath = rawCandidate.startsWith("file://")
        ? decodeURIComponent(rawCandidate.replace(/^file:\/\//, ""))
        : rawCandidate;

      const isApp = decodedPath.toLowerCase().endsWith(".app");
      let isDir = false;
      if (decodedPath && fsSync.existsSync(decodedPath) && !isApp) {
        try {
          isDir = fsSync.statSync(decodedPath).isDirectory();
        } catch {
          isDir = false;
        }
      }

      if (decodedPath && fsSync.existsSync(decodedPath) && (isApp || isDir)) {
        const nextFiles = Array.from(
          new Set([...(itemProps.appFiles.value || []), decodedPath]),
        );
        itemProps.appFiles.onChange?.(nextFiles);
        await showToast({
          style: Toast.Style.Success,
          title: "Item Loaded from Clipboard",
          message: path.basename(decodedPath),
        });
      } else {
        await showToast({
          style: Toast.Style.Failure,
          title: t.invalidAppBundleTitle,
          message: t.invalidAppBundleMessage,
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
            title={t.addCustomAppSubmit}
            icon={Icon.PlusCircle}
            onSubmit={handleSubmit}
          />
          <Action
            title={t.pasteAppAction}
            icon={Icon.Clipboard}
            shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
            onAction={handlePasteAppFromClipboard}
          />
          <Action
            title={t.pasteIconAction}
            icon={Icon.Image}
            shortcut={{ modifiers: ["opt", "cmd"], key: "v" }}
            onAction={handlePasteIconFromClipboard}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        {...itemProps.appFiles}
        title={t.addCustomAppPickerTitle}
        canChooseFiles={true}
        canChooseDirectories={true}
        allowMultipleSelection={true}
      />
      <Form.Description text={t.addCustomAppPickerDesc} />
      <Form.TextField
        {...itemProps.customName}
        title={t.itemNameFieldTitle}
        placeholder="Optional (used when adding a single item)"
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

interface AddAppViewProps {
  folder: Folder;
  onAppAdded: () => unknown | Promise<unknown>;
}

/**
 * View for searching installed apps and toggling them into/out of a folder.
 * - Enter: Toggle add/remove without closing the view
 * - ⌘ + Enter: Add app and immediately return to folder
 * - ⌘ + O: Pick a custom .app bundle directly from Finder
 */
export function AddAppView({ folder, onAppAdded }: AddAppViewProps) {
  const { pop } = useNavigation();
  const initialSnapshot = useMemo(() => getCachedInstalledAppsSync(), []);
  const [allAppsData, setAllAppsData] = useState<AppItem[] | undefined>(
    () => initialSnapshot?.items,
  );
  const [isLoading, setIsLoading] = useState<boolean>(
    () => !initialSnapshot?.items,
  );
  const [error, setError] = useState<Error | null>(null);

  async function refreshApps(forceRefresh: boolean, notify = false) {
    try {
      if (forceRefresh) {
        setIsLoading(true);
        await showToast({
          style: Toast.Style.Animated,
          title: t.refreshAppsAction,
        });
      }
      const items = await scanInstalledApps(forceRefresh);
      setError(null);
      setAllAppsData((prev) => {
        if (
          !forceRefresh &&
          prev &&
          prev.length === items.length &&
          prev.every(
            (p, i) => p.path === items[i].path && p.name === items[i].name,
          )
        ) {
          return prev;
        }
        return items;
      });
      if (notify) {
        await showToast({
          style: Toast.Style.Success,
          title: t.appsRefreshedToast,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    if (!initialSnapshot?.isFresh) {
      void refreshApps(false);
    }
  }, []);
  const [addedPaths, setAddedPaths] = useState<Set<string>>(
    () => new Set(folder.apps.map((a) => a.path)),
  );
  const [customAddedApps, setCustomAddedApps] = useState<AppItem[]>(
    () => folder.apps,
  );

  // Merge scanned apps with any custom-located apps already in the folder
  const mergedApps = useMemo(() => {
    const scanned = allAppsData ?? [];
    const seenPaths = new Set(scanned.map((a) => a.path));
    const extras = customAddedApps.filter((a) => !seenPaths.has(a.path));
    return [...scanned, ...extras].sort(
      (a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path),
    );
  }, [allAppsData, customAddedApps]);

  async function handleToggleApp(app: AppItem, closeAfter = false) {
    try {
      const isAlreadyInFolder = addedPaths.has(app.path);

      if (isAlreadyInFolder && !closeAfter) {
        await removeAppFromFolder(folder.id, app.path);
        setAddedPaths((prev) => {
          const next = new Set(prev);
          next.delete(app.path);
          return next;
        });
        await onAppAdded();
        await showToast({
          style: Toast.Style.Success,
          title: t.appRemovedTitle,
          message: t.appRemovedMessage(app.name),
        });
        return;
      }

      if (!isAlreadyInFolder) {
        // Queue background high-res icon extraction
        void getHighResAppIcon(app.path);

        await addAppToFolder(folder.id, app);
        setAddedPaths((prev) => {
          const next = new Set(prev);
          next.add(app.path);
          return next;
        });
        await onAppAdded();
        await showToast({
          style: Toast.Style.Success,
          title: t.appAddedTitle,
          message: t.appAddedMessage(app.name, folder.name),
        });
      }

      if (closeAfter) {
        pop();
      }
    } catch (err) {
      await showFailureToast(err, { title: t.errorTitle });
    }
  }

  async function handleCustomAppsAdded(apps: AppItem[]) {
    setAddedPaths((prev) => {
      const next = new Set(prev);
      for (const app of apps) next.add(app.path);
      return next;
    });
    setCustomAddedApps((prev) => {
      const existing = new Set(prev.map((a) => a.path));
      return [...prev, ...apps.filter((a) => !existing.has(a.path))];
    });
    await onAppAdded();
  }

  if (error && !allAppsData) {
    return (
      <List searchBarPlaceholder={t.addAppSearchPlaceholder}>
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
          title={t.errorTitle}
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title={t.retry}
                icon={Icon.ArrowClockwise}
                onAction={() => void refreshApps(true, true)}
              />
              <Action.Push
                title={t.addCustomAppAction}
                icon={Icon.Finder}
                shortcut={Keyboard.Shortcut.Common.Open}
                target={
                  <AddCustomAppForm
                    folder={folder}
                    onAppsAdded={handleCustomAppsAdded}
                  />
                }
              />
              <Action.Push
                title={t.addUrlAction}
                icon={Icon.Globe}
                shortcut={{ modifiers: ["cmd"], key: "u" }}
                target={
                  <AddUrlForm
                    folder={folder}
                    onItemAdded={(item) => handleCustomAppsAdded([item])}
                  />
                }
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={t.addAppSearchPlaceholder}
    >
      {mergedApps.length === 0 ? (
        <List.EmptyView
          icon={Icon.Finder}
          title={t.addAppSectionTitle(folder.name)}
          description={t.addCustomAppPickerDesc}
          actions={
            <ActionPanel>
              <Action.Push
                title={t.addCustomAppAction}
                icon={Icon.Finder}
                shortcut={Keyboard.Shortcut.Common.Open}
                target={
                  <AddCustomAppForm
                    folder={folder}
                    onAppsAdded={handleCustomAppsAdded}
                  />
                }
              />
              <Action.Push
                title={t.addUrlAction}
                icon={Icon.Globe}
                shortcut={{ modifiers: ["cmd"], key: "u" }}
                target={
                  <AddUrlForm
                    folder={folder}
                    onItemAdded={(item) => handleCustomAppsAdded([item])}
                  />
                }
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section
          title={t.addAppSectionTitle(folder.name)}
          subtitle={t.appsCount(addedPaths.size)}
        >
          {mergedApps.map((app) => {
            const isAlreadyInFolder = addedPaths.has(app.path);
            const itemType = getItemType(app);
            const missing = isAlreadyInFolder ? isItemMissing(app) : false;
            const customIconSrc = resolveItemCustomIconSource(app.customIcon);
            const listIcon = missing
              ? { source: Icon.Warning, tintColor: Color.Orange }
              : customIconSrc
                ? { source: customIconSrc }
                : itemType === "url"
                  ? { source: Icon.Globe, tintColor: Color.Blue }
                  : { fileIcon: app.path };

            return (
              <List.Item
                key={app.id}
                title={app.name}
                subtitle={app.path}
                keywords={app.keywords}
                icon={listIcon}
                accessories={[
                  isAlreadyInFolder
                    ? {
                        tag: {
                          value: t.alreadyAdded,
                          color: Color.Green,
                        },
                        icon: {
                          source: Icon.CheckCircle,
                          tintColor: Color.Green,
                        },
                      }
                    : {
                        text: t.canAdd,
                        icon: Icon.PlusCircle,
                      },
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title={
                        isAlreadyInFolder ? t.removeFromFolder : t.addToFolder
                      }
                      icon={
                        isAlreadyInFolder ? Icon.MinusCircle : Icon.PlusCircle
                      }
                      onAction={() => handleToggleApp(app, false)}
                    />
                    {!isAlreadyInFolder && (
                      <Action
                        title={t.addAndReturn}
                        icon={Icon.Check}
                        shortcut={{ modifiers: ["cmd"], key: "return" }}
                        onAction={() => handleToggleApp(app, true)}
                      />
                    )}
                    <Action
                      title={t.doneReturnToFolder}
                      icon={Icon.ArrowLeft}
                      shortcut={{ modifiers: ["cmd"], key: "d" }}
                      onAction={pop}
                    />
                    <Action.Push
                      title={t.addCustomAppAction}
                      icon={Icon.Finder}
                      shortcut={Keyboard.Shortcut.Common.Open}
                      target={
                        <AddCustomAppForm
                          folder={folder}
                          onAppsAdded={handleCustomAppsAdded}
                        />
                      }
                    />
                    <Action.Push
                      title={t.addUrlAction}
                      icon={Icon.Globe}
                      shortcut={{ modifiers: ["cmd"], key: "u" }}
                      target={
                        <AddUrlForm
                          folder={folder}
                          onItemAdded={(item) => handleCustomAppsAdded([item])}
                        />
                      }
                    />
                    {itemType !== "url" && !missing && (
                      <Action.ShowInFinder path={app.path} />
                    )}
                    <Action
                      title={t.refreshAppsAction}
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={() => void refreshApps(true, true)}
                    />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
    </List>
  );
}
