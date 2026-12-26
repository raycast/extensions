import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  showInFinder,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename, join } from "node:path";
import { useRef, useState } from "react";
import { tildePath } from "../../lib/actions/paths";
import { formatBytes } from "../../lib/archive/entries";
import { conflictHandlers, journalFor } from "../../lib/create-flow";
import { isFileKitError } from "../../lib/errors";
import { showFailure } from "../../lib/feedback";
import type { Preferences } from "../../lib/prefs";
import { raycastStorage } from "../../lib/storage/kv";
import { compareFolders, countStatuses, type DiffEntry, type DiffStatus, listTree } from "../../lib/sync/compare";
import { executeSync } from "../../lib/sync/execute";
import {
  type ConflictChoice,
  planOneWay,
  planTwoWay,
  stateFrom,
  type SyncAction,
  summarizeActions,
} from "../../lib/sync/plan";
import {
  createProfileStore,
  createStateStore,
  newProfile,
  type ProfileMode,
  type SyncProfile,
} from "../../lib/sync/profiles";
import { CompareView } from "../dev/CompareView";

export interface SyncSpec {
  source: string;
  dest: string;
  mode: ProfileMode;
  method: "quick" | "checksum";
  conflicts: ConflictChoice;
  ignore: string[];
  profileId?: string;
  name?: string;
}

const MODE_LABEL: Record<ProfileMode, string> = {
  update: "Update: copy new and changed files",
  mirror: "Mirror: also remove what's not in the source",
  "copy-new": "Add only: copy new files, change nothing",
  "two-way": "Two-way: keep both folders in step",
};

const STATUS: Record<DiffStatus, { title: string; color: Color; icon: Icon }> = {
  conflict: { title: "Needs Review", color: Color.Red, icon: Icon.ExclamationMark },
  "dest-newer": { title: "Newer in Destination", color: Color.Orange, icon: Icon.Clock },
  new: { title: "New", color: Color.Green, icon: Icon.PlusCircle },
  modified: { title: "Changed", color: Color.Blue, icon: Icon.ArrowRight },
  "only-dest": { title: "Only in Destination", color: Color.Purple, icon: Icon.MinusCircle },
  identical: { title: "Identical", color: Color.SecondaryText, icon: Icon.CheckCircle },
};

const ORDER: DiffStatus[] = ["conflict", "dest-newer", "new", "modified", "only-dest", "identical"];
const profiles = () => createProfileStore(raycastStorage);

async function runSync(spec: SyncSpec, actions: SyncAction[], prefs: Preferences): Promise<boolean> {
  const s = summarizeActions(actions);
  const lines = [
    s.copy && `Copy ${s.copy}`,
    s.replace && `Replace ${s.replace} (the old versions are kept)`,
    s.both && `Keep both for ${s.both}`,
    s.remove && `Move ${s.remove} aside (not deleted)`,
    s.skip && `Skip ${s.skip}`,
  ].filter(Boolean);
  if (s.copy + s.replace + s.remove + s.both === 0) {
    await showToast({ style: Toast.Style.Success, title: "Already in sync" });
    return false;
  }
  const ok = await confirmAlert({
    title: `Sync ${basename(spec.source)} → ${basename(spec.dest)}?`,
    message: `${lines.join("\n")}\n${formatBytes(s.bytes)} to copy. Replaced and removed items go to “.FileKit Versions” in the same folder, and Undo reverses everything.`,
    primaryAction: { title: "Sync", style: s.remove ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default },
  });
  if (!ok) return false;
  const controller = new AbortController();
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Syncing…",
    primaryAction: { title: "Cancel", onAction: () => controller.abort() },
  });
  try {
    const result = await executeSync(
      actions,
      { a: spec.source, b: spec.dest },
      {
        handlers: conflictHandlers(prefs),
        signal: controller.signal,
        onProgress: (f) => {
          toast.message = `${Math.round(f * 100)}%`;
        },
        sideNames: { a: basename(spec.source), b: basename(spec.dest) },
      },
    );
    if (result.items.length > 0) {
      await journalFor(prefs).record({
        type: "sync",
        label: `Synced ${basename(spec.source)} → ${basename(spec.dest)}`,
        items: result.items,
        createdFolders: result.createdFolders,
      });
    }
    if (result.cancelled) {
      await toast.hide();
      await showToast({
        style: Toast.Style.Success,
        title: "Stopped",
        message: result.done
          ? `${result.done} done, and Undo reverses them; run it again to finish`
          : "Nothing was changed",
      });
      return true;
    }
    if (spec.mode === "two-way" && spec.profileId) {
      const [a, b] = await Promise.all([
        listTree(spec.source, { ignore: spec.ignore }),
        listTree(spec.dest, { ignore: spec.ignore }),
      ]);
      await createStateStore(raycastStorage, spec.profileId).write(stateFrom(a.items, b.items));
    }
    if (spec.profileId)
      await profiles().update((list) => list.map((p) => (p.id === spec.profileId ? { ...p, lastRun: Date.now() } : p)));
    toast.style = result.failed.length ? Toast.Style.Failure : Toast.Style.Success;
    toast.title = result.failed.length
      ? `Synced ${result.done}, ${result.failed.length} failed`
      : `Synced ${result.done} items`;
    toast.message = result.failed[0] ? `${result.failed[0].rel}: ${result.failed[0].reason}` : undefined;
    toast.primaryAction = result.versions
      ? { title: "Show Old Versions", onAction: () => void showInFinder(result.versions as string) }
      : undefined;
    return true;
  } catch (error) {
    await toast.hide();
    if (controller.signal.aborted || (isFileKitError(error) && error.code === "aborted")) {
      await showToast({
        style: Toast.Style.Success,
        title: "Stopped",
        message: "What was copied stays; run it again to finish",
      });
      return true;
    }
    await showFailure(error, "Sync failed");
    return false;
  }
}

async function load(spec: SyncSpec, signal?: AbortSignal) {
  if (spec.mode === "two-way") {
    const [a, b] = await Promise.all([
      listTree(spec.source, { ignore: spec.ignore, signal }),
      listTree(spec.dest, { ignore: spec.ignore, signal }),
    ]);
    const state = spec.profileId ? await createStateStore(raycastStorage, spec.profileId).read() : {};
    return { entries: [] as DiffEntry[], twoWay: { a: a.items, b: b.items, state } };
  }
  const { entries } = await compareFolders(spec.source, spec.dest, {
    method: spec.method,
    ignore: spec.ignore,
    signal,
  });
  return { entries, twoWay: undefined };
}

/** Comparison counters and the per-file plan, with Sync Now. With verify, only shows differences. */
export function ComparisonView({
  spec,
  prefs,
  verify = false,
}: {
  spec: SyncSpec;
  prefs: Preferences;
  verify?: boolean;
}) {
  const abortable = useRef<AbortController>(null);
  const [exclude, setExclude] = useState<Set<string>>(new Set());
  const { data, isLoading, error, revalidate } = usePromise(
    (s: SyncSpec) => load(s, abortable.current?.signal),
    [spec],
    {
      abortable,
      onError: () => undefined,
    },
  );
  const entries = data?.entries ?? [];
  const actions: SyncAction[] = data?.twoWay
    ? planTwoWay(data.twoWay.a, data.twoWay.b, data.twoWay.state, {
        conflicts: spec.conflicts === "keep-both" ? "keep-both" : "skip",
        exclude,
      })
    : planOneWay(entries, { mode: spec.mode as "update", conflicts: spec.conflicts, exclude });
  const byRel = new Map(actions.map((a) => [a.rel, a]));
  const counts = countStatuses(entries);
  const toggle = (rel: string) =>
    setExclude((s) => {
      const n = new Set(s);
      if (n.has(rel)) n.delete(rel);
      else n.add(rel);
      return n;
    });
  const sync = async () => {
    if (await runSync(spec, actions, prefs)) revalidate();
  };
  const title = verify ? "Verify" : `${basename(spec.source)} → ${basename(spec.dest)}`;
  const summary = data?.twoWay
    ? (() => {
        const s = summarizeActions(actions);
        return `Copy ${s.copy} · Update ${s.replace} · Remove ${s.remove} · Review ${s.skip}`;
      })()
    : `Identical ${counts.identical.toLocaleString()} · New ${counts.new} · Changed ${counts.modified} · Review ${counts.conflict + counts["dest-newer"]} · Only there ${counts["only-dest"]}`;

  const common = (
    <>
      {!verify && (
        <Action
          title="Sync Now"
          icon={Icon.ArrowClockwise}
          shortcut={{ modifiers: ["cmd"], key: "return" }}
          onAction={sync}
        />
      )}
      <Action
        title="Compare Again"
        icon={Icon.Repeat}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
      <Action.ShowInFinder title="Show Source in Finder" path={spec.source} />
      <Action.ShowInFinder
        title="Show Destination in Finder"
        path={spec.dest}
        shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
      />
    </>
  );

  if (data?.twoWay) {
    return (
      <List isLoading={isLoading} navigationTitle={title} searchBarPlaceholder={summary}>
        <List.EmptyView
          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          title={error ? "Couldn't compare" : "Both folders are in step"}
          description={error?.message}
          actions={<ActionPanel>{common}</ActionPanel>}
        />
        {actions.map((a) => (
          <List.Item
            key={`${a.rel}-${a.from}-${a.kind}`}
            title={a.rel}
            subtitle={a.reason}
            icon={{
              source:
                a.kind === "skip" ? Icon.ExclamationMark : a.kind === "remove" ? Icon.MinusCircle : Icon.ArrowRight,
              tintColor: a.kind === "skip" ? Color.Red : Color.Blue,
            }}
            accessories={[
              {
                tag:
                  a.kind === "remove"
                    ? `remove on ${a.from === "a" ? basename(spec.source) : basename(spec.dest)}`
                    : `${a.kind} → ${a.to === "a" ? basename(spec.source) : basename(spec.dest)}`,
              },
              ...(exclude.has(a.rel) ? [{ tag: { value: "Excluded", color: Color.SecondaryText } }] : []),
            ]}
            actions={
              <ActionPanel>
                {common}
                <Action
                  title={exclude.has(a.rel) ? "Include" : "Exclude This Item"}
                  icon={Icon.EyeDisabled}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  onAction={() => toggle(a.rel)}
                />
              </ActionPanel>
            }
          />
        ))}
      </List>
    );
  }

  const shown = verify ? entries.filter((e) => e.status !== "identical") : entries;
  return (
    <List isLoading={isLoading} navigationTitle={title} searchBarPlaceholder={summary}>
      <List.EmptyView
        icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
        title={
          error
            ? "Couldn't compare"
            : isLoading
              ? "Comparing…"
              : verify
                ? `All ${counts.identical.toLocaleString()} files match`
                : "Nothing to compare"
        }
        description={
          error?.message ??
          (verify ? `Checked by ${spec.method === "checksum" ? "contents" : "size and date"}.` : undefined)
        }
        actions={<ActionPanel>{common}</ActionPanel>}
      />
      {ORDER.map((status) => {
        const group = shown.filter((e) => e.status === status);
        if (group.length === 0) return null;
        const meta = STATUS[status];
        const list = status === "identical" ? group.slice(0, 200) : group;
        return (
          <List.Section
            key={status}
            title={`${meta.title} (${group.length.toLocaleString()})`}
            subtitle={status === "identical" && group.length > 200 ? "first 200 shown" : undefined}
          >
            {list.map((e) => {
              const action = byRel.get(e.rel);
              const side = e.source ?? e.dest;
              const both = e.source && e.dest && !e.source.isDir;
              return (
                <List.Item
                  key={e.rel}
                  title={e.rel}
                  subtitle={e.reason}
                  icon={{ source: meta.icon, tintColor: meta.color }}
                  accessories={[
                    ...(exclude.has(e.rel)
                      ? [{ tag: { value: "Excluded", color: Color.SecondaryText } }]
                      : action && action.kind !== "skip" && !verify
                        ? [
                            {
                              tag: {
                                value: action.kind === "copy-both" ? "keep both" : action.kind,
                                color: meta.color,
                              },
                            },
                          ]
                        : []),
                    {
                      text: side?.isDir
                        ? `${side.files ?? 0} files · ${formatBytes(side.size)}`
                        : formatBytes(side?.size ?? 0),
                    },
                    ...(both
                      ? [
                          {
                            date: new Date(Math.max(e.source?.mtimeMs ?? 0, e.dest?.mtimeMs ?? 0)),
                            tooltip: "Newest change",
                          },
                        ]
                      : []),
                  ]}
                  actions={
                    <ActionPanel>
                      {common}
                      {status !== "identical" && (
                        <Action
                          title={exclude.has(e.rel) ? "Include" : "Exclude This Item"}
                          icon={Icon.EyeDisabled}
                          shortcut={Keyboard.Shortcut.Common.Edit}
                          onAction={() => toggle(e.rel)}
                        />
                      )}
                      {both && (
                        <Action.Push
                          title="Compare Contents"
                          icon={Icon.Sidebar}
                          target={
                            <CompareView paths={[join(spec.source, e.rel), join(spec.dest, e.rel)]} prefs={prefs} />
                          }
                        />
                      )}
                      {e.source && <Action.ShowInFinder title="Show Source Item" path={join(spec.source, e.rel)} />}
                      {e.dest && <Action.ShowInFinder title="Show Destination Item" path={join(spec.dest, e.rel)} />}
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        );
      })}
    </List>
  );
}

interface FormValues {
  name: string;
  source: string[];
  dest: string[];
  mode: ProfileMode;
  method: "quick" | "checksum";
  conflicts: ConflictChoice;
  ignore: string;
}

export function SyncSetupForm({
  prefs,
  profile,
  source,
  dest,
}: {
  prefs: Preferences;
  profile?: SyncProfile;
  source?: string;
  dest?: string;
}) {
  const { push, pop } = useNavigation();
  const [error, setError] = useState<string>();
  const toSpec = (v: FormValues): SyncSpec | undefined => {
    const s = v.source[0];
    const d = v.dest[0];
    if (!s || !d) {
      setError("Choose both folders");
      return undefined;
    }
    if (s === d || d.startsWith(`${s}/`) || s.startsWith(`${d}/`)) {
      setError("The folders can't be the same or inside each other");
      return undefined;
    }
    return {
      source: s,
      dest: d,
      mode: v.mode,
      method: v.method,
      conflicts: v.conflicts,
      ignore: v.ignore
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
      profileId: profile?.id,
      name: v.name,
    };
  };
  const save = async (v: FormValues) => {
    const spec = toSpec(v);
    if (!spec) return;
    const name = v.name.trim() || `${basename(spec.source)} → ${basename(spec.dest)}`;
    await profiles().update((list) =>
      profile
        ? list.map((p) => (p.id === profile.id ? { ...p, ...spec, name, id: p.id } : p))
        : [
            ...list,
            newProfile({
              name,
              source: spec.source,
              dest: spec.dest,
              mode: spec.mode,
              method: spec.method,
              conflicts: spec.conflicts,
              ignore: spec.ignore,
            }),
          ],
    );
    await showToast({ style: Toast.Style.Success, title: profile ? "Profile updated" : "Profile saved" });
    pop();
  };
  return (
    <Form
      navigationTitle={profile ? `Edit ${profile.name}` : "Compare & Sync"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Compare"
            icon={Icon.Sidebar}
            onSubmit={(v: FormValues) => {
              const spec = toSpec(v);
              if (spec) push(<ComparisonView spec={spec} prefs={prefs} />);
            }}
          />
          <Action.SubmitForm
            title={profile ? "Save Profile" : "Save as Profile"}
            icon={Icon.SaveDocument}
            shortcut={Keyboard.Shortcut.Common.Save}
            onSubmit={save}
          />
        </ActionPanel>
      }
    >
      {error && <Form.Description title="⚠︎" text={error} />}
      <Form.TextField id="name" title="Name" placeholder="Work → Backup Drive" defaultValue={profile?.name ?? ""} />
      <Form.FilePicker
        id="source"
        title="Source"
        canChooseDirectories
        canChooseFiles={false}
        allowMultipleSelection={false}
        defaultValue={[profile?.source ?? source].filter(Boolean) as string[]}
      />
      <Form.FilePicker
        id="dest"
        title="Destination"
        canChooseDirectories
        canChooseFiles={false}
        allowMultipleSelection={false}
        defaultValue={[profile?.dest ?? dest].filter(Boolean) as string[]}
      />
      <Form.Dropdown id="mode" title="Mode" defaultValue={profile?.mode ?? "update"}>
        {(Object.keys(MODE_LABEL) as ProfileMode[]).map((m) => (
          <Form.Dropdown.Item key={m} value={m} title={MODE_LABEL[m]} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown id="method" title="Compare By" defaultValue={profile?.method ?? "quick"}>
        <Form.Dropdown.Item value="quick" title="Size and date (fast)" />
        <Form.Dropdown.Item value="checksum" title="Contents (thorough)" />
      </Form.Dropdown>
      <Form.Dropdown id="conflicts" title="When Both Changed" defaultValue={profile?.conflicts ?? "skip"}>
        <Form.Dropdown.Item value="skip" title="Skip and let me review" />
        <Form.Dropdown.Item value="keep-both" title="Keep both copies" />
        <Form.Dropdown.Item value="source" title="Use the source version (one-way)" />
      </Form.Dropdown>
      <Form.TextArea
        placeholder={"node_modules\n*.log"}
        id="ignore"
        title="Ignore"
        defaultValue={(profile?.ignore ?? ["node_modules/", ".git/", "*.tmp"]).join("\n")}
        info=".gitignore-style patterns, one per line"
      />
      <Form.Description text="Nothing is overwritten or deleted: replaced and removed items are moved into “.FileKit Versions” in the destination, and Undo reverses a sync. Connect external drives and servers before comparing." />
    </Form>
  );
}

const specOf = (p: SyncProfile): SyncSpec => ({ ...p, profileId: p.id });

/** Saved profiles and a way to compare any two folders. */
export function CompareSyncHome({ prefs, source, dest }: { prefs: Preferences; source?: string; dest?: string }) {
  const { data, isLoading, revalidate } = usePromise(() => profiles().read());
  const remove = async (p: SyncProfile) => {
    if (
      await confirmAlert({
        title: `Delete “${p.name}”?`,
        message: "Only the profile is deleted; no files are touched.",
        primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
      })
    ) {
      await profiles().update((list) => list.filter((x) => x.id !== p.id));
      revalidate();
    }
  };
  return (
    <List searchBarPlaceholder="Search saved profiles…" isLoading={isLoading}>
      <List.Section title="New">
        <List.Item
          title="Compare Two Folders…"
          subtitle={source && dest ? `${basename(source)} ↔ ${basename(dest)}` : "Pick a source and a destination"}
          icon={Icon.Sidebar}
          actions={
            <ActionPanel>
              <Action.Push
                title="Compare Two Folders"
                icon={Icon.Sidebar}
                target={<SyncSetupForm prefs={prefs} source={source} dest={dest} />}
              />
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Profiles">
        {(data ?? []).map((p) => (
          <List.Item
            key={p.id}
            title={p.name}
            subtitle={`${tildePath(p.source)} → ${tildePath(p.dest)}`}
            icon={{ source: "compare-sync.png" }}
            accessories={[
              { tag: p.mode },
              ...(p.lastRun ? [{ date: new Date(p.lastRun), tooltip: "Last synced" }] : []),
            ]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Compare and Sync"
                  icon={Icon.ArrowClockwise}
                  target={<ComparisonView spec={specOf(p)} prefs={prefs} />}
                />
                <Action.Push
                  title="Verify by Contents"
                  icon={Icon.CheckCircle}
                  target={
                    <ComparisonView spec={{ ...specOf(p), method: "checksum", mode: "update" }} prefs={prefs} verify />
                  }
                />
                <Action.Push
                  title="Restore from Destination"
                  icon={Icon.ArrowCounterClockwise}
                  target={
                    <ComparisonView
                      spec={{
                        ...specOf(p),
                        source: p.dest,
                        dest: p.source,
                        mode: "update",
                        conflicts: "skip",
                        profileId: undefined,
                      }}
                      prefs={prefs}
                    />
                  }
                />
                <Action.Push
                  title="Edit Profile"
                  icon={Icon.Pencil}
                  shortcut={Keyboard.Shortcut.Common.Edit}
                  target={<SyncSetupForm prefs={prefs} profile={p} />}
                  onPop={revalidate}
                />
                <Action
                  title="Delete Profile"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => void remove(p)}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
