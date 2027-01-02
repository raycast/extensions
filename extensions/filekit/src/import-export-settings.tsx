import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  confirmAlert,
  Form,
  Icon,
  List,
  showHUD,
  showInFinder,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { conflictHandlers } from "./lib/create-flow";
import { showFailure } from "./lib/feedback";
import { createFile } from "./lib/filesystem/create";
import { getPrefs, type Preferences } from "./lib/prefs";
import {
  BUNDLE_LIMIT_BYTES,
  bundleSummary,
  type Collection,
  collectionParts,
  combine,
  type ImportMode,
  parseBundle,
  serializeBundle,
} from "./lib/settings/bundle";
import { readAllSettings, writeAllSettings } from "./lib/settings/stores";

type ExportKind = "settings" | "backup" | Collection;

const EXPORTS: { kind: ExportKind; title: string; subtitle: string; file: string; icon: Icon }[] = [
  {
    kind: "settings",
    title: "Export Settings",
    subtitle: "Templates, project templates, workflows, rules, favorites",
    file: "FileKit Settings",
    icon: Icon.Upload,
  },
  {
    kind: "backup",
    title: "Full Backup",
    subtitle: "Everything above, plus recent places, tags, pins and operation and run history",
    file: "FileKit Backup",
    icon: Icon.HardDrive,
  },
  {
    kind: "workflows",
    title: "Share Workflows",
    subtitle: "Your workflows and the organize rules they use; always merges on import",
    file: "FileKit Workflows",
    icon: Icon.List,
  },
  {
    kind: "templates",
    title: "Share Templates",
    subtitle: "File and project templates; always merges on import",
    file: "FileKit Templates",
    icon: Icon.Document,
  },
];

async function textFor(kind: ExportKind): Promise<string> {
  const parts = await readAllSettings(kind === "backup");
  if (kind === "workflows" || kind === "templates")
    return serializeBundle(collectionParts(parts, kind), new Date(), kind);
  if (kind === "settings") return serializeBundle({ ...parts, extras: undefined });
  return serializeBundle(parts);
}

async function applyImport(text: string, requested: ImportMode): Promise<boolean> {
  const parsed = parseBundle(text);
  const mode: ImportMode = parsed.collection ? "merge" : requested;
  const history = parsed.parts.extras?.journal?.length
    ? ` and ${parsed.parts.extras.journal.length} history entries`
    : "";
  const ok = await confirmAlert({
    title:
      mode === "replace"
        ? "Replace your FileKit settings?"
        : `Import ${parsed.collection ? `shared ${parsed.collection}` : "FileKit settings"}?`,
    message: `${bundleSummary(parsed.parts)}${history}${parsed.dropped > 0 ? `. ${parsed.dropped} invalid entries will be skipped` : ""}.${
      mode === "replace"
        ? " Your current templates, workflows, rules and favorite folders will be replaced."
        : " Nothing you have is removed."
    }`,
    primaryAction: {
      title: mode === "replace" ? "Replace" : "Import",
      style: mode === "replace" ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default,
    },
  });
  if (!ok) return false;
  await writeAllSettings(combine(await readAllSettings(true), parsed.parts, mode));
  await showToast({ style: Toast.Style.Success, title: "Imported", message: bundleSummary(parsed.parts) });
  return true;
}

function ImportForm() {
  const { pop } = useNavigation();
  async function submit(values: { file: string[]; mode: ImportMode }) {
    if (values.file.length === 0) return;
    let imported = 0;
    for (const path of values.file) {
      try {
        if ((await stat(path)).size > BUNDLE_LIMIT_BYTES) throw new Error("The file is larger than 10 MB");
        // Several files (shared collections) always merge, so later files can't wipe earlier ones.
        if (await applyImport(await readFile(path, "utf8"), values.file.length > 1 ? "merge" : values.mode))
          imported += 1;
      } catch (error) {
        await showFailure(error, `Couldn't import ${path.split("/").pop()}`);
      }
    }
    if (imported > 0) pop();
  }
  return (
    <Form
      navigationTitle="Import"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Import" icon={Icon.Download} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker id="file" title="Files" allowMultipleSelection canChooseDirectories={false} />
      <Form.Dropdown id="mode" title="Mode" defaultValue="merge">
        <Form.Dropdown.Item value="merge" title="Merge with my settings" />
        <Form.Dropdown.Item value="replace" title="Replace my settings (one file only)" />
      </Form.Dropdown>
      <Form.Description text="Pick one or more files: settings, a backup, or shared workflows and templates. Several files always merge. Raycast preferences (folders, apps, conflict policy) aren't part of these files; set them in Raycast Settings → Extensions → FileKit." />
    </Form>
  );
}

export default function Command() {
  const prefs: Preferences = getPrefs();
  const current = usePromise(() => readAllSettings());
  const summary = current.data ? bundleSummary(current.data) : "…";

  async function exportToFile(kind: ExportKind, file: string) {
    try {
      const date = new Date().toISOString().slice(0, 10);
      const result = await createFile(
        { dir: join(homedir(), "Downloads"), name: `${file} ${date}.json`, content: await textFor(kind) },
        { ...conflictHandlers(prefs), policy: "keep-both" },
      );
      await showInFinder(result.path);
      await showHUD(`Saved ${file} to Downloads`);
    } catch (error) {
      await showFailure(error, "Couldn't export");
    }
  }

  async function importFromClipboard() {
    try {
      if (await applyImport((await Clipboard.readText()) ?? "", "merge")) current.revalidate();
    } catch (error) {
      await showFailure(error, "Couldn't import");
    }
  }

  return (
    <List searchBarPlaceholder="Search import and export options…" isLoading={current.isLoading}>
      <List.Section title="Export" subtitle={summary}>
        {EXPORTS.map((e) => (
          <List.Item
            key={e.kind}
            title={e.title}
            subtitle={e.subtitle}
            icon={e.icon}
            actions={
              <ActionPanel>
                <Action title="Save to Downloads" icon={Icon.Upload} onAction={() => exportToFile(e.kind, e.file)} />
                <Action
                  title="Copy to Clipboard"
                  icon={Icon.Clipboard}
                  onAction={async () => {
                    await Clipboard.copy(await textFor(e.kind));
                    await showHUD(`Copied ${e.title.toLowerCase()}`);
                  }}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Import">
        <List.Item
          title="Import from File…"
          subtitle="Settings, a backup, or shared workflows and templates"
          icon={Icon.Download}
          actions={
            <ActionPanel>
              <Action.Push title="Import from File…" icon={Icon.Download} target={<ImportForm />} />
            </ActionPanel>
          }
        />
        <List.Item
          title="Import from Clipboard"
          subtitle="Merges with what you have"
          icon={Icon.Clipboard}
          actions={
            <ActionPanel>
              <Action title="Import from Clipboard" icon={Icon.Download} onAction={importFromClipboard} />
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Not Included">
        <List.Item title="Raycast preferences, which Raycast keeps itself" icon={Icon.Info} />
      </List.Section>
    </List>
  );
}
