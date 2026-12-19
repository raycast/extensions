import {
  Action,
  ActionPanel,
  Form,
  Icon,
  List,
  PopToRootType,
  environment,
  getApplications,
  getFrontmostApplication,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useForm, FormValidation, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { categoryExists, distinctCategories, generateId, loadShortcuts, resolveCategory, saveShortcuts } from "./data";
import { SpecialKeyMenu } from "./special-key-menu";
import { ShortcutRow } from "./shortcut-row";
import { ModifierActions, ModifierLegend } from "./modifier-shortcuts";
import { formatKeyInput, formatTagField, parseTagField } from "./schema";
import { UNCATEGORIZED } from "./types";
import type { NewShortcut, Shortcut } from "./types";

const runFile = promisify(execFile);

const isMac = process.platform === "darwin";

async function loadApps(detectActiveApp: boolean) {
  const [installed, frontmost] = await Promise.all([
    getApplications(),
    detectActiveApp ? getFrontmostApplication().catch(() => undefined) : undefined,
  ]);
  const active = frontmost?.bundleId === "com.raycast.macos" ? undefined : frontmost;
  const apps = active ? [...installed, active] : installed;
  // Categories store names, so two installations of one app share a single choice.
  const sorted = [...new Map(apps.map((app) => [app.name, app])).values()].sort((a, b) =>
    (a.localizedName ?? a.name).localeCompare(b.localizedName ?? b.name)
  );
  return { apps: sorted, activeName: active?.name };
}

interface FormValues {
  keys: string;
  title: string;
  tags: string;
}

export function ShortcutForm({
  existing,
  mutate,
  navigationTitle,
}: {
  existing?: Shortcut;
  mutate?: () => void;
  navigationTitle?: string;
}) {
  const editing = existing !== undefined;
  const { pop } = useNavigation();
  const recorder = useRef<AbortController | null>(null);
  useEffect(() => () => recorder.current?.abort(), []);

  const { data: knownCategories = existing?.category ? [existing.category] : [] } = usePromise(async () =>
    distinctCategories(await loadShortcuts())
  );
  const [chosenCategory, setCategory] = useState<string>();
  const [categoryFilter, setCategoryFilter] = useState("");
  const [categoryPicked, setCategoryPicked] = useState(false);

  const { data: appChoices, isLoading: appsLoading } = usePromise(loadApps, [!editing], { execute: isMac });
  const apps = appChoices?.apps ?? [];
  const category = chosenCategory ?? existing?.category ?? appChoices?.activeName ?? UNCATEGORIZED;
  const appNames = new Set(apps.map((app) => app.name));
  const needsRaycastItem = !apps.some((app) => app.bundleId === "com.raycast.macos" || app.name === "Raycast");
  if (needsRaycastItem) appNames.add("Raycast");
  const savedCategories = knownCategories.filter((name) => name !== UNCATEGORIZED && !appNames.has(name));

  const typed = categoryFilter.trim();
  const query = typed.toLowerCase();
  const existingCategories = [UNCATEGORIZED, ...knownCategories];
  const visibleCategories = existingCategories.filter((c) => !query || c.toLowerCase().includes(query));
  const canCreate = typed.length > 0 && !categoryExists(existingCategories, typed);
  const showCurrent = !visibleCategories.includes(category);

  const draftCategory = isMac ? category : resolveCategory(category, categoryPicked, typed, existingCategories);
  const { handleSubmit, itemProps, values, setValue, setValidationError, focus } = useForm<FormValues>({
    initialValues: {
      keys: existing?.keys ?? "",
      title: existing?.title ?? "",
      tags: formatTagField(existing?.tags),
    },
    validation: {
      title: FormValidation.Required,
      keys: FormValidation.Required,
    },
    async onSubmit(values) {
      const shortcut: NewShortcut = {
        category: draftCategory,
        title: values.title.trim(),
        keys: values.keys.trim(),
        tags: parseTagField(values.tags),
      };

      const items = await loadShortcuts();
      if (existing) {
        const idx = items.findIndex((i) => i.id === existing.id);
        items[idx] = { ...existing, ...shortcut, id: existing.id, source: undefined, sourceFile: undefined };
      } else {
        items.push({ ...shortcut, id: generateId() });
      }

      await saveShortcuts(items);
      mutate?.();
      const title = existing ? "Shortcut updated" : mutate ? "Shortcut added" : "Shortcut saved";
      await showToast({ style: Toast.Style.Success, title });
      pop();
    },
  });

  const draft = {
    category: draftCategory,
    title: values.title.trim() || "Untitled Shortcut",
    keys: values.keys.trim(),
    tags: parseTagField(values.tags),
  };
  const draftApp = apps.find((app) => app.name === draftCategory);

  function applyShortcutKeys(keys: string) {
    setValue("keys", formatKeyInput(keys));
    setValidationError("keys", undefined);
  }

  function appendKey(key: string) {
    applyShortcutKeys((itemProps.keys.value ?? "") + key);
    focus("keys");
  }

  async function recordHotkey() {
    if (recorder.current) return;
    const controller = new AbortController();
    recorder.current = controller;
    try {
      const { stdout } = await runFile(
        "/usr/bin/osascript",
        ["-l", "JavaScript", join(environment.assetsPath, "record-hotkey.js")],
        { signal: controller.signal, timeout: 20000 }
      );
      const keys = stdout.trim();
      if (keys === ":timeout") {
        await showHUD("Timeout. Open Raycast to Continue", { popToRootType: PopToRootType.Suspended });
      } else if (keys) {
        applyShortcutKeys(keys);
        focus("title");
        await showHUD(`Recorded ${keys} · Reopen Raycast to continue`, { popToRootType: PopToRootType.Suspended });
      }
    } catch {
      if (!controller.signal.aborted)
        await showToast({
          style: Toast.Style.Failure,
          title: "Could not record hotkey",
          message: "Try again or type it in Keys.",
        });
    } finally {
      recorder.current = null;
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Shortcut" icon={Icon.Checkmark} onSubmit={handleSubmit} />
          <Action.Push
            title="Preview on List"
            icon={Icon.Eye}
            target={
              <List navigationTitle="Shortcut Preview">
                <ShortcutRow
                  shortcut={draft}
                  icon={
                    draftApp
                      ? { fileIcon: draftApp.path }
                      : isMac && draftCategory === "Raycast"
                        ? Icon.RaycastLogoPos
                        : undefined
                  }
                />
              </List>
            }
          />
          {isMac && (
            <Action
              title="Record Hotkey"
              icon={Icon.CircleFilled}
              // eslint-disable-next-line @raycast/prefer-common-shortcut, @raycast/no-ambiguous-platform-shortcut -- macOS-only; ⌘R records a hotkey rather than refreshing the view.
              shortcut={{ modifiers: ["cmd"], key: "r" }}
              onAction={recordHotkey}
            />
          )}
          <SpecialKeyMenu onInsert={appendKey} />
          {isMac && <ModifierActions onAppend={appendKey} />}
        </ActionPanel>
      }
      navigationTitle={navigationTitle}
    >
      <Form.TextField
        title="Keys"
        placeholder={isMac ? "⌘R to record, or type e.g. ⌘F12" : "Type a shortcut, e.g. Esc"}
        {...itemProps.keys}
        onChange={(text) => itemProps.keys.onChange?.(formatKeyInput(text))}
        onBlur={(event) => {
          // The recorder can move focus before Raycast reflects the new value in a blur event.
          if (!recorder.current) itemProps.keys.onBlur?.(event);
        }}
      />

      <Form.Description text={`Press ${isMac ? "⌘S" : "Ctrl+Shift+K"} to choose a special key.`} />
      {isMac && (
        <>
          <ModifierLegend />
          <Form.Separator />
        </>
      )}
      {isMac ? (
        <Form.Dropdown
          id="category"
          title="App"
          placeholder="Search apps"
          value={category}
          onChange={setCategory}
          isLoading={appsLoading}
        >
          <Form.Dropdown.Item value={UNCATEGORIZED} title="Other" />
          <Form.Dropdown.Section title="Installed Apps">
            {needsRaycastItem && <Form.Dropdown.Item value="Raycast" title="Raycast" icon={Icon.RaycastLogoPos} />}
            {apps.map((app) => (
              <Form.Dropdown.Item
                key={app.name}
                value={app.name}
                title={app.localizedName ?? app.name}
                icon={{ fileIcon: app.path }}
              />
            ))}
          </Form.Dropdown.Section>
          {savedCategories.length > 0 && (
            <Form.Dropdown.Section title="Saved Categories">
              {savedCategories.map((name) => (
                <Form.Dropdown.Item key={name} value={name} title={name} />
              ))}
            </Form.Dropdown.Section>
          )}
        </Form.Dropdown>
      ) : (
        <Form.Dropdown
          id="category"
          title="Category"
          placeholder="Category"
          filtering={false}
          value={category}
          onChange={(value) => {
            setCategory(value);
            setCategoryPicked(true);
          }}
          onSearchTextChange={(text) => {
            setCategoryFilter(text);
            setCategoryPicked(false);
          }}
        >
          {visibleCategories.map((c) => (
            <Form.Dropdown.Item key={c} value={c} title={c} />
          ))}
          {showCurrent && <Form.Dropdown.Item key={category} value={category} title={category} />}
          {canCreate && <Form.Dropdown.Item key="__create" value={typed} title={`Create new: ${typed}`} />}
        </Form.Dropdown>
      )}
      <Form.TextField title="Title" placeholder="Title" {...itemProps.title} />
      <Form.TextArea title="Tags" placeholder="One tag per line" {...itemProps.tags} />
    </Form>
  );
}
