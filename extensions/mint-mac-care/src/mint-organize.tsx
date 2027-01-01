import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  Toast,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { appearanceNow } from "./appearance";
import { AskingMintRow } from "./asking-mint";
import { useEffect, useRef, useState } from "react";
import { openMint, plural, runMintSurface, shortPath } from "./mint-cli";
import { AutoCareJSON, actablePreview, folderCare, folderStatus, organizeCount } from "./mint-model";
import { savedFolderProgress } from "./mint-saved";
import { noteOrganized, organizedFolders } from "./recent-store";

import { AutoCareAction, ownKey } from "./mint-actions";
import { MissingMint } from "./missing-mint";
import { runConfirmedInMint } from "./confirm-in-mint";
import { NATIVE_APPROVAL_CAPABILITY, hasCapability } from "./mint-parity";
import { useMintCLI } from "./use-mint-cli";
import { usePlanWall } from "./plan-wall";
import { Folder, SortResult, TEMPLATES, Template, templateTitle } from "./mint-panes";
import { accent } from "./mint-visuals";
import { organizePicture } from "./organize-figures";
import { useStrike } from "./use-strike";

// Topics needs rules set up in Mint, so Raycast offers the other three.
const OFFERED = TEMPLATES.filter((template) => template.id !== "topics");

type OrganizeResponse = { preview: boolean; folder: string; result: SortResult };

export default function Command(props: LaunchProps<{ launchContext?: { folder?: string } }>) {
  const { resolution, recheck } = useMintCLI();
  if (resolution.status !== "ready") return <MissingMint resolution={resolution} onRetry={recheck} />;
  // Mint 1.2 confirms a folder's removal in its own window (row 16, 2026-11-05).
  return (
    <FolderList
      cli={resolution.path}
      canStop={hasCapability(resolution.version, NATIVE_APPROVAL_CAPABILITY)}
      asked={props.launchContext?.folder}
    />
  );
}

function FolderList({ cli, canStop, asked }: { cli: string; canStop: boolean; asked?: string }) {
  // The folder Mac Status opened, selected until the person moves.
  const [wantedID, setWantedID] = useState<string | undefined>(asked);
  // The folders as Mint last listed them, drawn at once and checked again behind them: each
  // request starts a Mint process of its own (about 1.5 s, 5 s on a busy Mac, 2026-11-10).
  // The folders are drawn as soon as Mint lists them; each folder's Auto Care joins when its own answer
  // comes (both used to wait for the slower of the two Mint launches, 2026-11-12).
  const listed = useCachedPromise(
    async (path: string) =>
      (await runMintSurface<{ folders: Folder[] }>(path, { action: "organize.folders" }, 30_000)).folders.filter(
        (folder) => folder.enabled !== false,
      ),
    [cli],
    { failureToastOptions: { title: "Folders not loaded yet" } },
  );
  const careList = useCachedPromise(
    async (path: string) =>
      runMintSurface<AutoCareJSON>(path, { action: "autocare.list" }, 30_000).catch(() => undefined),
    [cli],
  );
  const folders = {
    data: listed.data ? { folders: listed.data, care: careList.data } : undefined,
    isLoading: listed.isLoading,
    error: listed.error,
    revalidate: () => {
      listed.revalidate();
      careList.revalidate();
    },
  };
  const saved = savedFolderProgress(organizedFolders());
  // A folder is previewed once it is selected, never all at once on opening:
  // each preview walks the folder (Greptile, PR #31781).
  const [selected, setSelected] = useState<string | undefined>();

  const addFolder = (
    <Action.Push
      title="Add a Folder…"
      icon={Icon.NewFolder}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<AddFolder cli={cli} onAdded={folders.revalidate} />}
    />
  );
  // The same, where it is the panel's first action (↵): no key of its own (`ownKey`).
  const addFolderFirst = (
    <Action.Push
      title="Add a Folder…"
      icon={Icon.NewFolder}
      target={<AddFolder cli={cli} onAdded={folders.revalidate} />}
    />
  );

  return (
    <List
      isLoading={folders.isLoading}
      isShowingDetail={(folders.data?.folders.length ?? 0) > 0}
      navigationTitle="Organize a Folder"
      searchBarPlaceholder="Filter folders"
      selectedItemId={wantedID}
      onSelectionChange={(id) => {
        setSelected(id ?? undefined);
        if (wantedID && id !== wantedID) setWantedID(undefined);
      }}
    >
      {folders.error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Folders not loaded yet"
          description={folders.error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={folders.revalidate} />
              <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
              {addFolder}
            </ActionPanel>
          }
        />
      ) : folders.isLoading && (folders.data?.folders.length ?? 0) === 0 ? (
        <AskingMintRow title="Asking Mint for its folders…" />
      ) : !folders.isLoading && (folders.data?.folders.length ?? 0) === 0 ? (
        <List.EmptyView
          icon={Icon.Folder}
          title="No folders yet"
          description="Add Desktop, Downloads or any folder, pick a template, and Mint sorts its loose files."
          actions={<ActionPanel>{addFolderFirst}</ActionPanel>}
        />
      ) : null}
      {folders.data?.folders.map((folder) => (
        <FolderRow
          key={folder.path}
          cli={cli}
          folder={folder}
          active={selected === folder.path}
          care={folderCare(folder.path, folders.data?.care)}
          saved={saved[folder.path]}
          addFolder={addFolder}
          canStop={canStop}
          onChanged={folders.revalidate}
        />
      ))}
    </List>
  );
}

/**
 * One folder: how many loose files it would sort (the dropdown's last count
 * at once, then a fresh preview), and on the right where they go. ↵
 * organizes it.
 */
function FolderRow({
  cli,
  folder,
  active,
  care,
  saved,
  addFolder,
  canStop,
  onChanged,
}: {
  cli: string;
  folder: Folder;
  active: boolean;
  care: string;
  saved: number | undefined;
  addFolder: React.ReactElement;
  canStop: boolean;
  onChanged: () => void;
}) {
  const name = folderName(folder.path);
  const [run, setRun] = useState<{ categories: string[] } | undefined>();
  const [receipt, setReceipt] = useState<{ text: string } | undefined>();
  const strike = useStrike();
  // The plan wall (2026-11-10): where the week's free allowance keeps files in place.
  const wall = usePlanWall(cli);
  const [wanted, setWanted] = useState(active);
  useEffect(() => {
    if (active) setWanted(true);
  }, [active]);
  // The preview walks the folder; it ends with this pane (`runMintSurface`'s signal).
  const previewEnd = useRef<AbortController>(undefined);
  const preview = usePromise(
    async (path: string, target: string) =>
      runMintSurface<OrganizeResponse>(
        path,
        { action: "organize.preview", path: target },
        10 * 60_000,
        previewEnd.current?.signal,
      ),
    [cli, folder.path],
    { execute: wanted, abortable: previewEnd },
  );
  // The plan the pane drew stays on screen through a run, so its rows can be struck.
  const [plan, setPlan] = useState<SortResult | undefined>();
  // The preview the last run used: after a run, its count is no longer the folder's (round 15, VM walk 6 A1). Nor, once
  // the template changed, is where it puts the files.
  const [spent, setSpent] = useState<SortResult | undefined>();
  const counted = organizeCount({ plan, preview: preview.data?.result, spent, saved });
  const result = counted.result;
  const toSort = counted.toSort;
  const ready = actablePreview(preview, spent);
  const appearance = appearanceNow();
  const busy = Boolean(run) || strike.active;

  /**
   * The folder's destinations are struck as their files land, and the window
   * stays open with the result where the plan was. It used to close with a
   * HUD, which read as Raycast quitting (Yukun's recording, 2026-09-30).
   */
  async function organize(planned: SortResult) {
    if (busy) return;
    const categories = Object.entries(planned.categoryCounts ?? {})
      .filter(([, count]) => count > 0)
      .map(([category]) => category);
    setPlan(planned);
    setReceipt(undefined);
    strike.reset();
    setRun({ categories });
    strike.begin(categories.length);
    try {
      const response = await runMintSurface<OrganizeResponse>(
        cli,
        { action: "organize.run", path: folder.path, confirmed: true },
        10 * 60_000,
      );
      const moved = response.result.filesMoved;
      // Mint's menu bar count of this folder is from before the run: Mac Status and this list count it afresh.
      noteOrganized(folder.path);
      const failed = Math.max(response.result.errors?.length ?? 0, response.result.organizeFailures?.length ?? 0);
      const landed = Object.entries(response.result.categoryCounts ?? {})
        .filter(([, count]) => count > 0)
        .map(([category]) => category);
      const folders = landed.length;
      const held = (response.result.planLimitBlockedCount ?? 0) > 0;
      strike.end(landed, () => {
        setRun(undefined);
        setReceipt({
          text:
            moved === 0 && !held
              ? "already tidy"
              : failed
                ? `${plural(moved, "file")} sorted · ${failed} left in place`
                : `${plural(moved, "file")} sorted into ${plural(folders, "folder")}`,
        });
        setSpent(planned);
        setPlan(undefined);
        preview.revalidate();
        onChanged();
        if (held) wall.held();
      });
      if (failed) {
        await showToast({
          style: Toast.Style.Failure,
          title: `${failed} left in place`,
          message:
            response.result.organizeFailures?.[0]?.message ?? response.result.errors?.[0] ?? "macOS refused the move.",
        });
      }
    } catch (error) {
      strike.end([], () => {
        setRun(undefined);
        setPlan(undefined);
      });
      await showToast({
        style: Toast.Style.Failure,
        title: `${name} not organized`,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async function setTemplate(mode: Template) {
    setReceipt(undefined);
    // Where its files go changes with the template: from here on the old one's folders are not shown as the new one's.
    const before = spent;
    setSpent(preview.data?.result ?? { filesMoved: 0 });
    const toast = await showToast({ style: Toast.Style.Animated, title: "Changing the template…" });
    try {
      await runMintSurface(cli, { action: "organize.configure", path: folder.path, mode, confirmed: true }, 60_000);
      toast.style = Toast.Style.Success;
      toast.title = `${name} sorts ${templateTitle(mode).toLowerCase()}`;
      onChanged();
      preview.revalidate();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      setSpent(before);
      toast.title = "Template not changed";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }

  return (
    <List.Item
      id={folder.path}
      icon={{ fileIcon: folder.path }}
      title={name}
      accessories={[
        preview.isLoading && toSort === undefined
          ? { icon: Icon.CircleProgress, tooltip: "Mint is looking at its files" }
          : receipt && !busy && toSort === 0
            ? { icon: { source: Icon.CheckCircle, tintColor: accent(appearance) }, text: "Tidy" }
            : {
                text: busy ? "Organizing" : folderStatus(toSort),
                tooltip: preview.isLoading ? "Mint is checking again" : undefined,
              },
      ]}
      detail={
        <List.Item.Detail
          isLoading={preview.isLoading}
          markdown={`${organizePicture(folder, care, result, toSort, appearance, {
            struck: strike.struck,
            gone: strike.gone,
            running: run
              ? `Organizing · ${run.categories.filter((category) => strike.struck.has(category)).length} of ${plural(run.categories.length, "folder")}`
              : undefined,
            receipt: receipt && !busy ? { bytes: 0, text: receipt.text } : undefined,
          })}`}
        />
      }
      actions={
        <ActionPanel>
          {!busy && ready && ready.filesMoved > 0 ? (
            <Action
              title={`Organize ${plural(ready.filesMoved, "File")}`}
              icon={Icon.Wand}
              onAction={() => organize(ready)}
            />
          ) : null}
          <Action.Push
            title="See Every File"
            icon={Icon.List}
            target={
              <OrganizePreview cli={cli} folder={folder} known={busy ? undefined : result} onOrganize={organize} />
            }
          />
          <Action.ShowInFinder path={folder.path} />
          <ActionPanel.Submenu
            title="Change Template"
            icon={Icon.AppWindowGrid2x2}
            shortcut={{ modifiers: ["cmd"], key: "t" }}
          >
            {OFFERED.map((template) => (
              <Action
                key={template.id}
                title={template.title}
                icon={template.id === folder.organizeTemplate ? Icon.CheckCircle : Icon.Circle}
                onAction={() => setTemplate(template.id)}
              />
            ))}
          </ActionPanel.Submenu>
          {addFolder}
          <ActionPanel.Section>
            <Action
              title="Preview Again"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={() => {
                setReceipt(undefined);
                preview.revalidate();
              }}
            />
            <AutoCareAction context={{ section: "folders", folder: folder.path }} />
            {canStop ? (
              <Action
                title="Stop Managing This Folder…"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                onAction={async () => {
                  const stopped = await runConfirmedInMint(
                    cli,
                    { action: "organize.remove", path: folder.path },
                    { done: () => `Mint no longer manages ${name}`, failed: `${name} is still managed` },
                  );
                  if (stopped) onChanged();
                }}
              />
            ) : null}
            <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function OrganizePreview({
  cli,
  folder,
  known,
  onOrganize,
}: {
  cli: string;
  folder: Folder;
  /** The row's own preview, listed at once while Mint looks again: the page was blank until then. */
  known: SortResult | undefined;
  onOrganize: (planned: SortResult) => void;
}) {
  const { pop } = useNavigation();
  const name = folderName(folder.path);
  const previewEnd = useRef<AbortController>(undefined);
  const preview = usePromise(
    async (path: string, target: string) =>
      runMintSurface<OrganizeResponse>(
        path,
        { action: "organize.preview", path: target },
        10 * 60_000,
        previewEnd.current?.signal,
      ),
    [cli, folder.path],
    { abortable: previewEnd, failureToastOptions: { title: "Preview not ready yet" } },
  );
  // What is on screen while Mint looks; what ↵ organizes by is only its last answer. A failed look shows neither.
  const result = preview.error ? undefined : (preview.data?.result ?? known);
  const ready = actablePreview(preview);
  const groups = Object.entries(result?.categoryCounts ?? {})
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);
  const kept = result?.needsReviewPaths ?? [];

  // Back to the folder first, so its destinations are struck where the person is looking.
  const organize = (planned: SortResult) => {
    pop();
    onOrganize(planned);
  };

  const failed = Boolean(preview.error) && !preview.isLoading;
  const actions = (
    <ActionPanel>
      {failed ? <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={preview.revalidate} /> : null}
      {ready && ready.filesMoved > 0 ? (
        <Action title={`Organize ${name}`} icon={Icon.Wand} onAction={() => organize(ready)} />
      ) : null}
      <Action.ShowInFinder path={folder.path} />
      {failed ? null : (
        <Action
          title="Preview Again"
          icon={Icon.ArrowClockwise}
          shortcut={ownKey(ready && ready.filesMoved > 0 ? 2 : 1, Keyboard.Shortcut.Common.Refresh)}
          onAction={preview.revalidate}
        />
      )}
    </ActionPanel>
  );

  return (
    <List
      isLoading={preview.isLoading}
      navigationTitle={`Organize ${name} ${templateTitle(folder.organizeTemplate).toLowerCase()}`}
      searchBarPlaceholder={`Search ${name}…`}
    >
      {!preview.isLoading && result && result.filesMoved === 0 ? (
        <List.EmptyView
          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          title={`${name} is tidy`}
          description={`Every loose file is already sorted ${templateTitle(folder.organizeTemplate).toLowerCase()}.`}
          actions={actions}
        />
      ) : null}
      {failed ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Preview not ready yet"
          description={preview.error?.message}
          actions={actions}
        />
      ) : null}
      {preview.isLoading && !result ? <AskingMintRow title={`Looking at where ${name}'s files go…`} /> : null}
      {groups.map(([category, count]) => {
        const samples = result?.plannedSamples?.[category] ?? [];
        return (
          <List.Section key={category} title={category} subtitle={`${plural(count, "file")} will move here`}>
            {samples.map((sample) => (
              <List.Item
                key={sample}
                icon={{ fileIcon: `${folder.path}/${sample}` }}
                title={sample}
                accessories={[{ text: `→ ${category}` }]}
                actions={actions}
              />
            ))}
            {count > samples.length ? (
              <List.Item
                icon={Icon.Ellipsis}
                title={`and ${plural(count - samples.length, "more file")}`}
                actions={actions}
              />
            ) : null}
          </List.Section>
        );
      })}
      {result && (result.alreadyInPlaceCount ?? 0) > 0 && result.filesMoved > 0 ? (
        <List.Section title="Already in place">
          <List.Item
            icon={Icon.CheckCircle}
            title={`${plural(result.alreadyInPlaceCount ?? 0, "file")} already sit where this template puts them`}
            actions={actions}
          />
        </List.Section>
      ) : null}
      {kept.length ? (
        <List.Section title="Stay where they are" subtitle="On your Ignore list">
          {kept.map((path) => (
            <List.Item
              key={path}
              icon={{ fileIcon: path }}
              title={folderName(path)}
              subtitle={shortPath(path)}
              actions={actions}
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}

function AddFolder({ cli, onAdded }: { cli: string; onAdded: () => void }) {
  const { pop } = useNavigation();
  async function submit(values: { folder: string[]; template: Template }) {
    const path = values.folder[0];
    if (!path) {
      await showToast({ style: Toast.Style.Failure, title: "Choose a folder" });
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Adding the folder…" });
    try {
      await runMintSurface(cli, { action: "organize.add", path, confirmed: true }, 60_000);
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Folder not added";
      toast.message = error instanceof Error ? error.message : String(error);
      return;
    }
    // The folder is in Mint from here on, whatever happens to its template.
    onAdded();
    try {
      await runMintSurface(cli, { action: "organize.configure", path, mode: values.template, confirmed: true }, 60_000);
      toast.style = Toast.Style.Success;
      toast.title = `${folderName(path)} added`;
      toast.message = "Nothing moves until you organize it.";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = `${folderName(path)} added, but its template was not set`;
      toast.message = `Choose its template in Mint before you organize it. ${error instanceof Error ? error.message : String(error)}`;
    }
    pop();
  }
  return (
    <Form
      navigationTitle="Add a Folder"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Folder" icon={Icon.NewFolder} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="folder"
        title="Folder"
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
      />
      <Form.Dropdown id="template" title="Sort its files" defaultValue="media">
        {OFFERED.map((template) => (
          <Form.Dropdown.Item key={template.id} value={template.id} title={template.title} />
        ))}
      </Form.Dropdown>
      <Form.Description text="Nothing moves when you add it. Preview first, then organize. Undo needs the moved files and their recovery records to remain available." />
    </Form>
  );
}

function folderName(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? path;
}
