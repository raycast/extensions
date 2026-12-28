import {
  Action,
  ActionPanel,
  type Application,
  Form,
  getApplications,
  Icon,
  launchCommand,
  LaunchType,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useForm, FormValidation, usePromise, runAppleScript, showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { getActiveApplication } from "./active-app";
import { categoryExists, distinctCategories, generateId, loadShortcuts, resolveCategory, saveShortcuts } from "./data";
import { appendKeyToken, formatKeyInput } from "./key-input";
import { ModifierActions } from "./modifier-shortcuts";
import { RECORD_HOTKEY_SCRIPT } from "./scripts/record-hotkey";
import { SpecialKeyMenu } from "./special-key-menu";
import { addTag, filterTags, findTag, toggleTag } from "./tags";
import { UNCATEGORIZED } from "./types";
import type { NewShortcut, Shortcut } from "./types";

interface FormValues {
  keys: string;
  title: string;
}

export interface ShortcutDraft {
  existingId?: string;
  category: string;
  app: string;
  appBundleId: string;
  title: string;
  keys: string;
  tags: string[];
}

const appKey = (app: Application) => app.bundleId ?? app.name;

function uniqueSentinel(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let value = base;
  while (used.has(value)) value = `_${value}`;
  return value;
}
const isMac = process.platform === "darwin";

export function ShortcutForm({
  existing,
  mutate,
  draft,
  root = false,
}: {
  existing?: Shortcut;
  mutate?: () => void;
  draft?: ShortcutDraft;
  root?: boolean;
}) {
  const existingId = existing?.id ?? draft?.existingId;
  const editing = existingId !== undefined;
  const { pop } = useNavigation();
  const recorder = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
      recorder.current?.abort();
    },
    []
  );

  const initialTags = draft?.tags ?? existing?.tags ?? [];
  const [tags, setTags] = useState<string[]>(initialTags);
  const [knownTags, setKnownTags] = useState<string[]>(initialTags);
  const [knownCategories, setKnownCategories] = useState<string[]>(
    draft?.category
      ? [draft.category, ...(existing?.category ? [existing.category] : [])]
      : existing?.category
        ? [existing.category]
        : []
  );
  const [category, setCategory] = useState<string>(draft?.category ?? existing?.category ?? UNCATEGORIZED);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [categoryPicked, setCategoryPicked] = useState(Boolean(draft));
  const [tagQuery, setTagQuery] = useState("");
  const [app, setApp] = useState(draft?.app ?? existing?.app ?? "");
  const [appBundleId, setAppBundleId] = useState(draft?.appBundleId ?? existing?.appBundleId ?? "");
  const appTouched = useRef(Boolean(draft));

  useEffect(() => {
    loadShortcuts()
      .then((items) => {
        const tagSet = new Set<string>();
        for (const s of items) {
          if (s.id !== existingId) {
            for (const t of s.tags ?? []) tagSet.add(t);
          }
        }
        setKnownTags([...new Set([...initialTags, ...tagSet])].sort());
        setKnownCategories(distinctCategories(items));
      })
      .catch(() => undefined);
  }, [existingId]);

  const { data: appChoices } = usePromise(
    async (existingId: string | undefined) => {
      const [installed, frontmost] = await Promise.all([
        getApplications().catch(() => [] as Application[]),
        !existingId ? getActiveApplication() : Promise.resolve(undefined),
      ]);
      const active = frontmost;
      const apps = new Map<string, Application>();
      for (const item of [...installed, ...(active ? [active] : [])]) {
        apps.set(appKey(item), item);
      }
      return {
        apps: [...apps.values()].sort((a, b) => (a.localizedName ?? a.name).localeCompare(b.localizedName ?? b.name)),
        active,
      };
    },
    [existingId]
  );
  const apps = appChoices?.apps ?? [];
  const noAppValue = uniqueSentinel("__no_app__", [...apps.map(appKey), app, appBundleId].filter(Boolean));

  useEffect(() => {
    if (existing || appTouched.current) return;
    const active = appChoices?.active;
    if (!active) return;
    setApp(active.name);
    setAppBundleId(active.bundleId ?? "");
  }, [appChoices, existing]);

  const selectedApp = app
    ? apps.find((item) => (appBundleId ? item.bundleId === appBundleId : [item.name, item.localizedName].includes(app)))
    : undefined;
  const selectedAppKey = selectedApp ? appKey(selectedApp) : app ? appBundleId || app : noAppValue;
  const missingApp = app && !selectedApp;

  const typed = categoryFilter.trim();
  const query = typed.toLowerCase();
  const existingCategories = [UNCATEGORIZED, ...knownCategories];
  const visibleCategories = existingCategories.filter((c) => !query || c.toLowerCase().includes(query));
  const canCreate = typed.length > 0 && !categoryExists(existingCategories, typed);
  const showCurrent = !visibleCategories.includes(category);

  const trimmedTagQuery = tagQuery.trim();
  const allTagValues = [...new Set([...knownTags, ...tags])];
  const tagNoneValue = uniqueSentinel("__no_tags__", allTagValues);
  const tagCreateValue = uniqueSentinel("__create_tag__", [...allTagValues, tagNoneValue]);
  const visibleTagOptions = filterTags(allTagValues, tagQuery);
  const canCreateTag = trimmedTagQuery.length > 0 && !findTag(allTagValues, trimmedTagQuery);
  const tagSummary = tags.length > 0 ? tags.join(", ") : "No tags";

  const { handleSubmit, itemProps, setValue, values, focus } = useForm<FormValues>({
    initialValues: {
      keys: draft?.keys ?? existing?.keys ?? "",
      title: draft?.title ?? existing?.title ?? "",
    },
    validation: {
      title: FormValidation.Required,
      keys: FormValidation.Required,
    },
    async onSubmit(values) {
      const cleaned = tags.map((t) => t.trim()).filter((t) => t.length > 0);

      const shortcut: NewShortcut = {
        category: resolveCategory(category, categoryPicked, typed, existingCategories),
        app: app.trim() || undefined,
        appBundleId: appBundleId.trim() || undefined,
        title: values.title.trim(),
        keys: values.keys.trim(),
        tags: cleaned.length > 0 ? cleaned : undefined,
      };

      try {
        const items = await loadShortcuts();
        if (existingId) {
          const idx = items.findIndex((i) => i.id === existingId);
          if (idx >= 0) {
            items[idx] = { ...items[idx], ...shortcut, id: existingId, source: undefined, sourceFile: undefined };
          }
        } else {
          items.push({ ...shortcut, id: generateId() });
        }

        await saveShortcuts(items);
        mutate?.();
        showToast({ style: Toast.Style.Success, title: existing ? "Shortcut updated" : "Shortcut added" });
        pop();
      } catch (e) {
        await showFailureToast(e, { title: "Could not save shortcut" });
      }
    },
  });

  function appendKey(key: string) {
    setValue("keys", appendKeyToken(itemProps.keys.value ?? "", key));
    focus("keys");
  }

  function buildDraft(keys = values.keys): ShortcutDraft {
    return {
      existingId,
      category: resolveCategory(category, categoryPicked, typed, existingCategories),
      app,
      appBundleId,
      title: values.title,
      keys,
      tags,
    };
  }

  async function resumeForm(draftNext: ShortcutDraft) {
    try {
      await launchCommand({
        name: "index",
        type: LaunchType.UserInitiated,
        context: { resumeDraft: draftNext },
      });
      return true;
    } catch (e) {
      await showFailureToast(e, { title: "Could not reopen form" });
      return false;
    }
  }

  async function recordHotkey() {
    if (recorder.current) return;
    const controller = new AbortController();
    recorder.current = controller;
    const currentDraft = buildDraft();
    try {
      const stdout = await runAppleScript(RECORD_HOTKEY_SCRIPT, [], {
        language: "JavaScript",
        signal: controller.signal,
        timeout: 20000,
      });
      const keys = stdout.trim();
      if (keys === ":timeout") {
        if (mounted.current) {
          await showFailureToast(new Error("Recording timed out"), { title: "Recording timed out" });
        } else {
          await resumeForm(currentDraft);
        }
      } else if (keys) {
        if (mounted.current) {
          setValue("keys", keys);
          await showToast({ style: Toast.Style.Success, title: `Recorded ${keys}` });
        } else {
          await resumeForm({ ...currentDraft, keys });
        }
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        if (mounted.current) {
          await showFailureToast(e, { title: "Could not record hotkey" });
        } else {
          await resumeForm(currentDraft);
        }
      }
    } finally {
      recorder.current = null;
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={editing ? "Save Shortcut" : "Add Shortcut"}
            icon={editing ? Icon.CheckCircle : Icon.Plus}
            onSubmit={handleSubmit}
          />
          {isMac && (
            <Action
              title="Record Hotkey"
              icon={Icon.CircleFilled}
              shortcut={{
                macOS: { modifiers: ["cmd"], key: "r" },
                Windows: { modifiers: ["ctrl", "shift"], key: "r" },
              }}
              onAction={recordHotkey}
            />
          )}
          <SpecialKeyMenu onInsert={appendKey} />
          {isMac && <ModifierActions onAppend={appendKey} />}
        </ActionPanel>
      }
      navigationTitle={root ? undefined : editing ? "Edit Shortcut" : "Add Shortcut"}
    >
      <Form.TextField
        title="Keys"
        placeholder="⌘T or Hyper + O"
        info={isMac ? "Hold ⌘ and press 1–4 to append: 1 ⌃ · 2 ⌥ · 3 ⌘ · 4 ⇧" : undefined}
        {...itemProps.keys}
        onBlur={(event) => {
          itemProps.keys.onBlur?.(event);
          setValue("keys", formatKeyInput(itemProps.keys.value ?? ""));
        }}
      />
      <Form.TextField title="Title" placeholder="Title" {...itemProps.title} />
      <Form.Dropdown
        id="app"
        title="App"
        placeholder="Optional app"
        value={selectedAppKey}
        onChange={(value) => {
          appTouched.current = true;
          if (value === noAppValue) {
            setApp("");
            setAppBundleId("");
            return;
          }
          const chosen = apps.find((item) => appKey(item) === value);
          if (chosen) {
            setApp(chosen.name);
            setAppBundleId(chosen.bundleId ?? "");
          } else {
            setApp(value);
            setAppBundleId("");
          }
        }}
      >
        <Form.Dropdown.Item value={noAppValue} title="None" />
        {apps.map((item) => (
          <Form.Dropdown.Item
            key={appKey(item)}
            value={appKey(item)}
            title={item.localizedName ?? item.name}
            icon={{ fileIcon: item.path }}
          />
        ))}
        {missingApp && <Form.Dropdown.Item key={selectedAppKey} value={selectedAppKey} title={app} />}
      </Form.Dropdown>
      <Form.Dropdown
        id="category"
        title="Category"
        placeholder="Category"
        filtering={false}
        value={category}
        onChange={(value) => {
          setCategory(value);
          setCategoryFilter("");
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
      <Form.Dropdown
        id="tags"
        title="Tags"
        placeholder="Search or create tag"
        filtering={false}
        value={tagNoneValue}
        onSearchTextChange={setTagQuery}
        onChange={(value) => {
          if (value === tagNoneValue) return;
          if (value === tagCreateValue) {
            const next = addTag(tags, trimmedTagQuery);
            setTags(next);
            if (next !== tags) {
              setKnownTags((prev) =>
                findTag(prev, trimmedTagQuery) ? prev : [...prev, trimmedTagQuery].sort((a, b) => a.localeCompare(b))
              );
            }
          } else {
            setTags(toggleTag(tags, value));
          }
          setTagQuery("");
        }}
      >
        <Form.Dropdown.Item value={tagNoneValue} title={tagSummary} />
        {visibleTagOptions.map((tag) => (
          <Form.Dropdown.Item
            key={tag}
            value={tag}
            title={tag}
            icon={findTag(tags, tag) ? Icon.CheckCircle : Icon.Circle}
          />
        ))}
        {canCreateTag && (
          <Form.Dropdown.Item
            key={tagCreateValue}
            value={tagCreateValue}
            title={`Create new tag: "${trimmedTagQuery}"`}
            icon={Icon.Plus}
          />
        )}
      </Form.Dropdown>
    </Form>
  );
}
