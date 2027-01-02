import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Detail,
  Icon,
  type Image,
  Keyboard,
  launchCommand,
  LaunchType,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
  trash,
} from "@raycast/api";
import { createDeeplink, usePromise } from "@raycast/utils";
import { readdir } from "node:fs/promises";
import { basename } from "node:path";
import { type ReactNode, useMemo, useState } from "react";
import manifest from "../../../package.json";
import { tildePath } from "../../lib/actions/paths";
import { journalFor } from "../../lib/create-flow";
import { describeError } from "../../lib/errors";
import { showFailure } from "../../lib/feedback";
import { getSelection } from "../../lib/finder/selection";
import { queryFrontFinderWindow } from "../../lib/finder/target";
import { COMMAND_CATEGORY, HOME_CATEGORIES, type HomeCategory } from "../../lib/home/catalog";
import { createHomeStore, type HomeState, pushRecentItem, togglePinned } from "../../lib/home/state";
import { folderKind, suggestActions } from "../../lib/home/suggest";
import { undoOperation } from "../../lib/operations/undo";
import type { FileOperation } from "../../lib/operations/types";
import type { Preferences } from "../../lib/prefs";
import { raycastStorage } from "../../lib/storage/kv";
import { createWorkflowStore, describeStep } from "../../lib/workflows/engine";
import type { FileAction, SelectionInfo } from "../file-action-types";
import { actionIcon, allFileActions, inspectSelection } from "../registry";
import { SelectionGate } from "../SelectionGate";
import { syncFileActions } from "../sync/sync-actions";
import { RunWorkflowView } from "../workflows/RunWorkflowView";
import { HOME_TOOLS } from "./home-tools";

interface HomeItem {
  id: string;
  title: string;
  subtitle?: string;
  icon: Image.ImageLike;
  keywords: string[];
  category?: HomeCategory;
  /** Either a view to push or something to run. */
  view?: () => ReactNode;
  run?: () => Promise<void>;
  deeplink?: string;
}

const TOUR = `# Welcome to FileKit

**Everything files. One keystroke away.**

FileKit works on what you're looking at in Finder: the front window's folder, or the items you've selected.

## Where to start

- **New File** and **Quick New File**, here in Home, create a file in the Finder folder.
- **File Actions** shows everything you can do with the selection: copy paths, rename, convert, compress, organize, tag and more.
- **Workflows** chain steps like *rename → organize → sync* or *resize → remove metadata → zip → move*, show a preview first and can be rolled back. Start from a template in Manage Workflows.
- **Find Duplicates** and **Analyze Folder** tidy up a folder, always with a preview first.

## Safe by design

- Nothing is ever overwritten silently: a clash gets a free name like \`notes 2.md\`.
- Almost everything can be undone with **Undo Last FileKit Operation**, and **FileKit History** keeps the last 100.
- Removing files always shows them first, and offers an undoable Review folder alongside the Trash.

## Make it yours

Pin what you use most here with ⌘⇧P, give commands hotkeys in Raycast Settings, and choose your terminal, editors and git client in FileKit's preferences.

## More commands

To keep Raycast's search tidy, related commands are grouped into toolkits: Organize, Finder, Developer, Workflows & Automation, PDF, Media and Security & Privacy. Everything is also here in Home, and you can give any command its own entry in Raycast Settings → Extensions → FileKit.
`;

const commands = manifest.commands.filter((c) => c.name !== "filekit-home");

/** Launches a command; a command the user hasn't turned on can't be launched, so say how to turn it on. */
export async function launchOrExplain(name: string, title: string): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: `${title} is turned off`,
      message: "Turn it on in Raycast Settings → Extensions → FileKit",
      primaryAction: { title: "Open FileKit Settings", onAction: () => void openExtensionPreferences() },
    });
  }
}

async function loadSelection(): Promise<(SelectionInfo & { contents?: string[] }) | undefined> {
  try {
    const info = await inspectSelection(await getSelection());
    if (info.folders === 1 && info.paths.length === 1) {
      // Look inside the folder (names only, first 500) so suggestions fit what it holds.
      const contents = (await readdir(info.paths[0]).catch(() => [] as string[])).slice(0, 500);
      return { ...info, contents };
    }
    return info;
  } catch {
    return undefined;
  }
}

function ago(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ts).toLocaleDateString();
}

/** FileKit Home: every command, the actions that fit the Finder selection, workflows, pins and recent activity. */
export function HomeView({ prefs }: { prefs: Preferences }) {
  const store = useMemo(() => createHomeStore(raycastStorage), []);
  const state = usePromise(() => store.read());
  const selection = usePromise(loadSelection, [], { onError: () => undefined });
  const workflows = usePromise(() => createWorkflowStore(raycastStorage).read());
  const activity = usePromise(() =>
    journalFor(prefs)
      .list()
      .then((ops) => ops.slice(0, 5)),
  );
  const [category, setCategory] = useState<"all" | HomeCategory>("all");
  const [search, setSearch] = useState("");
  const home: HomeState = state.data ?? { pinned: [], recent: [], onboarded: true };
  const sel = selection.data;

  const update = (change: (s: HomeState) => HomeState) =>
    state.mutate(store.update(change), { optimisticUpdate: (s) => change(s ?? home) });
  const used = (id: string) => void update((s) => pushRecentItem(s, id));

  const items = useMemo(() => {
    const map = new Map<string, HomeItem>();
    for (const c of commands) {
      map.set(`cmd:${c.name}`, {
        id: `cmd:${c.name}`,
        title: c.title,
        subtitle: c.description,
        icon: c.icon ? { source: c.icon } : Icon.Dot,
        keywords: [c.name, ...(COMMAND_CATEGORY[c.name] ? [COMMAND_CATEGORY[c.name]] : [])],
        category: COMMAND_CATEGORY[c.name],
        run: () => launchOrExplain(c.name, c.title),
        deeplink: createDeeplink({ command: c.name }),
      });
    }
    for (const t of HOME_TOOLS) {
      map.set(`cmd:${t.name}`, {
        id: `cmd:${t.name}`,
        title: t.title,
        subtitle: t.description,
        icon: { source: t.icon },
        keywords: [t.name, t.category],
        category: t.category,
        view: t.view,
        run: t.run,
      });
    }
    if (sel) {
      for (const a of [...allFileActions(), ...syncFileActions()].filter(
        (x: FileAction) => !x.applies || x.applies(sel),
      )) {
        if (a.element) continue;
        map.set(`action:${a.id}`, {
          id: `action:${a.id}`,
          title: a.title,
          subtitle: sel.paths.length === 1 ? basename(sel.paths[0]) : `${sel.paths.length} items`,
          icon: actionIcon(a),
          keywords: a.keywords ?? [],
          view: a.view ? () => a.view?.(sel.paths, prefs) : undefined,
          run: a.run ? () => (a.run as NonNullable<FileAction["run"]>)(sel.paths, prefs) : undefined,
        });
      }
    }
    for (const w of workflows.data ?? []) {
      map.set(`workflow:${w.id}`, {
        id: `workflow:${w.id}`,
        title: w.name,
        subtitle: w.steps.map(describeStep).join(" → "),
        icon: { source: "run-workflow.png" },
        keywords: ["workflow"],
        category: "Automate",
        view: () =>
          sel ? (
            <RunWorkflowView paths={sel.paths} workflow={w} prefs={prefs} />
          ) : (
            <SelectionGate>{(paths) => <RunWorkflowView paths={paths} workflow={w} prefs={prefs} />}</SelectionGate>
          ),
        deeplink: createDeeplink({ command: "run-workflow", context: { workflowId: w.id } }),
      });
    }
    return map;
  }, [sel, workflows.data, prefs]);

  const render = (item: HomeItem, section: string) => {
    const pinned = home.pinned.includes(item.id);
    return (
      <List.Item
        key={`${section}:${item.id}`}
        title={item.title}
        subtitle={item.subtitle}
        icon={item.icon}
        keywords={item.keywords}
        accessories={
          pinned && section !== "pinned"
            ? [{ icon: { source: Icon.Pin, tintColor: Color.SecondaryText }, tooltip: "Pinned" }]
            : []
        }
        actions={
          <ActionPanel>
            {item.view ? (
              <Action.Push title="Open" icon={Icon.ArrowRight} target={item.view()} onPush={() => used(item.id)} />
            ) : (
              <Action
                title="Run"
                icon={Icon.Play}
                onAction={() => {
                  used(item.id);
                  item.run?.().catch(showFailure);
                }}
              />
            )}
            <Action
              title={pinned ? "Unpin" : "Pin to Home"}
              icon={pinned ? Icon.PinDisabled : Icon.Pin}
              shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
              onAction={() => update((s) => togglePinned(s, item.id))}
            />
            {item.deeplink && (
              <>
                <Action.CreateQuicklink
                  title="Create Quicklink"
                  quicklink={{ name: `FileKit: ${item.title}`, link: item.deeplink }}
                />
                <Action.CopyToClipboard
                  title="Copy Deeplink"
                  content={item.deeplink}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
                />
              </>
            )}
          </ActionPanel>
        }
      />
    );
  };

  async function undo(op: FileOperation) {
    if (prefs.confirmDestructive) {
      const ok = await confirmAlert({
        title: `Undo “${op.label}”?`,
        primaryAction: { title: "Undo", style: Alert.ActionStyle.Destructive },
      });
      if (!ok) return;
    }
    const journal = journalFor(prefs);
    const r = await undoOperation(op, (p) => trash(p));
    await journal.setStatus(op.id, r.status);
    await showToast({ style: r.status === "undone" ? Toast.Style.Success : Toast.Style.Failure, title: r.summary });
    activity.revalidate();
  }

  const searching = search.trim().length > 0;
  const resolve = (ids: string[]) => ids.map((id) => items.get(id)).filter((x): x is HomeItem => Boolean(x));
  // Workflows that start by keeping images fit a folder of photos, and now run on the files inside it.
  const imageWorkflows =
    sel && sel.contents && folderKind(sel.contents) === "images"
      ? (workflows.data ?? [])
          .filter((w) => {
            const first = w.steps[0];
            return first?.type === "filter" && first.filter.kinds?.includes("Images");
          })
          .map((w) => `workflow:${w.id}`)
      : [];
  const suggested = sel
    ? resolve([
        ...imageWorkflows.slice(0, 2),
        ...suggestActions({ paths: sel.paths, folders: sel.folders, contents: sel.contents }).map(
          (id) => `action:${id}`,
        ),
      ]).slice(0, 6)
    : [];
  const selLabel = sel ? (sel.paths.length === 1 ? basename(sel.paths[0]) : `${sel.paths.length} items`) : "";
  const all = [...items.values()];
  const actionItems = all.filter((i) => i.id.startsWith("action:"));
  const categories = category === "all" ? HOME_CATEGORIES : [category];

  return (
    <List
      isLoading={state.isLoading || selection.isLoading || workflows.isLoading}
      searchBarPlaceholder={
        sel ? `Search commands, workflows and actions for ${selLabel}…` : "Search commands, actions and workflows…"
      }
      onSearchTextChange={setSearch}
      filtering
      searchBarAccessory={
        <List.Dropdown tooltip="Category" value={category} onChange={(v) => setCategory(v as "all" | HomeCategory)}>
          <List.Dropdown.Item value="all" title="Everything" />
          {HOME_CATEGORIES.map((c) => (
            <List.Dropdown.Item key={c} value={c} title={c} />
          ))}
        </List.Dropdown>
      }
    >
      {!home.onboarded && !searching && category === "all" && (
        <List.Section title="Welcome to FileKit">
          <List.Item
            title="Take the Two-Minute Tour"
            icon={{ source: "extension-icon.png" }}
            actions={
              <ActionPanel>
                <Action.Push title="Open Tour" target={<Detail markdown={TOUR} navigationTitle="FileKit" />} />
              </ActionPanel>
            }
          />
          <List.Item
            title="Allow Finder Access"
            subtitle="FileKit asks Finder for the front folder and the selection"
            icon={Icon.Finder}
            actions={
              <ActionPanel>
                <Action
                  title="Check Finder Access"
                  onAction={async () => {
                    try {
                      await queryFrontFinderWindow();
                      await showToast({ style: Toast.Style.Success, title: "Finder access works" });
                    } catch (e) {
                      await showToast({
                        style: Toast.Style.Failure,
                        title: "Finder access is blocked",
                        message: describeError(e).title,
                      });
                    }
                  }}
                />
              </ActionPanel>
            }
          />
          <List.Item
            title="Choose Your Apps"
            subtitle="Terminal, code editor, text editor, image editor, git client"
            icon={Icon.AppWindowGrid3x3}
            actions={
              <ActionPanel>
                <Action title="Open Preferences" onAction={openExtensionPreferences} />
              </ActionPanel>
            }
          />
          <List.Item
            title="Done, Hide Welcome"
            icon={Icon.CheckCircle}
            actions={
              <ActionPanel>
                <Action title="Hide Welcome" onAction={() => update((s) => ({ ...s, onboarded: true }))} />
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      {!searching && category === "all" && home.pinned.length > 0 && (
        <List.Section title="Pinned">{resolve(home.pinned).map((i) => render(i, "pinned"))}</List.Section>
      )}
      {sel && suggested.length > 0 && !searching && (
        <List.Section title={`Suggested for ${selLabel}`}>{suggested.map((i) => render(i, "suggested"))}</List.Section>
      )}
      {!searching && category === "all" && home.recent.length > 0 && (
        <List.Section title="Recent">{resolve(home.recent).map((i) => render(i, "recent"))}</List.Section>
      )}
      {!searching && category === "all" && (activity.data?.length ?? 0) > 0 && (
        <List.Section title="Recent Activity">
          {activity.data?.map((op) => (
            <List.Item
              key={op.id}
              title={op.label}
              icon={Icon.Clock}
              accessories={[{ text: op.status === "undone" ? "undone" : ago(op.timestamp) }]}
              actions={
                <ActionPanel>
                  {op.undoable && op.status !== "undone" && (
                    <Action title="Undo" icon={Icon.Undo} onAction={() => undo(op).catch(showFailure)} />
                  )}
                  {op.items[0] && <Action.ShowInFinder path={op.items[0].path} />}
                  {op.items[0] && (
                    <Action.CopyToClipboard
                      title="Copy Path"
                      content={tildePath(op.items[0].path)}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  )}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      {searching && sel && (
        <List.Section title={`Actions for ${selLabel}`}>{actionItems.map((i) => render(i, "actions"))}</List.Section>
      )}
      {categories.map((c) => (
        <List.Section key={c} title={c}>
          {all.filter((i) => i.category === c).map((i) => render(i, c))}
        </List.Section>
      ))}
    </List>
  );
}
