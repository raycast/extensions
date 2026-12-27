import {
  Action,
  ActionPanel,
  type Application,
  Form,
  getApplications,
  getFrontmostApplication,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useForm, FormValidation, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { categoryExists, distinctCategories, generateId, loadShortcuts, resolveCategory, saveShortcuts } from "./data";
import { UNCATEGORIZED } from "./types";
import type { NewShortcut, Shortcut } from "./types";

interface FormValues {
  keys: string;
  title: string;
}

const NO_APP = "__none__";
const appKey = (app: Application) => app.bundleId ?? app.name;

export function ShortcutForm({ existing, mutate }: { existing?: Shortcut; mutate: () => void }) {
  const editing = existing !== undefined;
  const { pop } = useNavigation();

  const [tags, setTags] = useState<string[]>(existing?.tags ?? []);
  const [knownTags, setKnownTags] = useState<string[]>(existing?.tags ?? []);
  const [knownCategories, setKnownCategories] = useState<string[]>(existing?.category ? [existing.category] : []);
  const [category, setCategory] = useState<string>(existing?.category ?? UNCATEGORIZED);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [categoryPicked, setCategoryPicked] = useState(false);
  const [app, setApp] = useState(existing?.app ?? "");
  const [appBundleId, setAppBundleId] = useState(existing?.appBundleId ?? "");
  const appTouched = useRef(false);

  useEffect(() => {
    loadShortcuts().then((items) => {
      const tagSet = new Set<string>();
      for (const s of items) {
        if (s.id !== existing?.id) {
          for (const t of s.tags ?? []) tagSet.add(t);
        }
      }
      setKnownTags([...new Set([...(existing?.tags ?? []), ...tagSet])].sort());
      setKnownCategories(distinctCategories(items));
    });
  }, [existing?.id]);

  const { data: appChoices } = usePromise(
    async (existingId: string | undefined) => {
      const [installed, frontmost] = await Promise.all([
        getApplications().catch(() => [] as Application[]),
        !existingId ? getFrontmostApplication().catch(() => undefined) : Promise.resolve(undefined),
      ]);
      const active = frontmost?.bundleId === "com.raycast.macos" ? undefined : frontmost;
      const apps = new Map<string, Application>();
      for (const item of [...installed, ...(active ? [active] : [])]) {
        apps.set(appKey(item), item);
      }
      return {
        apps: [...apps.values()].sort((a, b) => (a.localizedName ?? a.name).localeCompare(b.localizedName ?? b.name)),
        active,
      };
    },
    [existing?.id]
  );
  const apps = appChoices?.apps ?? [];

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
  const selectedAppKey = selectedApp ? appKey(selectedApp) : app ? appBundleId || app : NO_APP;
  const missingApp = app && !selectedApp;

  const typed = categoryFilter.trim();
  const query = typed.toLowerCase();
  const existingCategories = [UNCATEGORIZED, ...knownCategories];
  const visibleCategories = existingCategories.filter((c) => !query || c.toLowerCase().includes(query));
  const canCreate = typed.length > 0 && !categoryExists(existingCategories, typed);
  const showCurrent = !visibleCategories.includes(category);

  const { handleSubmit, itemProps } = useForm<FormValues>({
    initialValues: {
      keys: existing?.keys ?? "",
      title: existing?.title ?? "",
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

      const items = await loadShortcuts();
      if (existing) {
        const idx = items.findIndex((i) => i.id === existing.id);
        items[idx] = { ...existing, ...shortcut, id: existing.id, source: undefined, sourceFile: undefined };
      } else {
        items.push({ ...shortcut, id: generateId() });
      }

      await saveShortcuts(items);
      mutate();
      showToast({ style: Toast.Style.Success, title: existing ? "Shortcut updated" : "Shortcut added" });
      pop();
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title={editing ? "Save Shortcut" : "Add Shortcut"} onSubmit={handleSubmit} />
        </ActionPanel>
      }
      navigationTitle={editing ? "Edit Shortcut" : "Add Shortcut"}
    >
      <Form.TextField title="Keys" placeholder="Hyper + O + G" {...itemProps.keys} />
      <Form.TextField title="Title" placeholder="Title" {...itemProps.title} />
      <Form.Dropdown
        id="app"
        title="App"
        placeholder="Optional app"
        value={selectedAppKey}
        onChange={(value) => {
          appTouched.current = true;
          if (value === NO_APP) {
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
        <Form.Dropdown.Item value={NO_APP} title="None" />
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
      <Form.TagPicker id="tags" title="Tags" value={tags} onChange={setTags} placeholder="Tags">
        {knownTags.map((t) => (
          <Form.TagPicker.Item key={t} value={t} title={t} />
        ))}
      </Form.TagPicker>
    </Form>
  );
}
