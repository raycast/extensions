import { useEffect, useRef, useState } from "react";
import {
  ActionPanel,
  Action,
  Alert,
  Clipboard,
  Form,
  Grid,
  Icon,
  List,
  PopToRootType,
  Toast,
  Keyboard,
  closeMainWindow,
  confirmAlert,
  environment,
  getPreferenceValues,
  openExtensionPreferences,
  popToRoot,
  showHUD,
  showToast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { existsSync } from "fs";
import { homedir } from "os";
import { join } from "path";
import { addText } from "swift:../swift";
import {
  ensureLibraryDir,
  getLibraryDir,
  getThumbnailDir,
  loadLibrary,
} from "./lib/library";
import { deleteMeme, markUsed, reconcileLibrary } from "./lib/ingest";
import { imageClipboardContent } from "./lib/insert";
import { readClipboardSource, saveSource } from "./lib/save";
import { importMemeLibrary, makeThumbnails, Source } from "./lib/store";
import { Meme } from "./lib/types";
import { EditMemeForm } from "./edit-meme-form";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function Command() {
  const { primaryAction } = getPreferenceValues<Preferences>();
  const [columns, setColumns] = useState(5);
  const [selected, setSelected] = useState<string | null>(null);
  // Images added or deleted in Finder show up at once: the index is
  // reconciled with the folder (under the lock) before the grid lists it.
  const {
    data: memes,
    isLoading,
    error,
    revalidate,
  } = usePromise(async () => {
    // A damaged index.json throws here, so the grid shows the error and the
    // user chooses Rebuild Index. Opening the grid never replaces it.
    loadLibrary();
    // If the folder scan fails, the grid still shows the memes it has.
    await reconcileLibrary().catch(() => undefined);
    return loadLibrary().memes;
  });

  // Show the grid at once, then make missing thumbnails (for example, for
  // images added in Finder). The grid uses them the next time it opens; a
  // reload now would blank every cell while Raycast loads the new images.
  const thumbnailsStarted = useRef(false);
  useEffect(() => {
    const missing = memes?.filter((meme) => !meme.thumbnail) ?? [];
    if (isLoading || thumbnailsStarted.current || missing.length === 0) return;
    thumbnailsStarted.current = true;
    makeThumbnails(getThumbnailDir(), missing);
  }, [memes, isLoading]);

  async function rebuildIndex() {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Rebuilding index…",
    });
    try {
      const { removed, added, total } = await reconcileLibrary();
      toast.style = Toast.Style.Success;
      toast.title = "Index rebuilt";
      toast.message = `${total} images · ${removed} removed · ${added} added`;
      revalidate();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Rebuild failed";
      toast.message = errorMessage(err);
    }
  }

  const libraryActions = (
    <ActionPanel.Section>
      <Action.Push
        title="Save from Clipboard History"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<ClipboardHistory onSave={revalidate} />}
      />
      <Action.Push
        title="Import from Meme Library"
        icon={Icon.Download}
        shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
        target={<ImportForm onImported={revalidate} />}
      />
      <Action.ShowInFinder
        title="Open Library Folder"
        path={getLibraryDir()}
        shortcut={Keyboard.Shortcut.Common.Open}
      />
      <Action
        title="Rebuild Index"
        icon={Icon.ArrowClockwise}
        shortcut={{ modifiers: ["cmd"], key: "r" }}
        onAction={rebuildIndex}
      />
    </ActionPanel.Section>
  );

  async function confirmAndDelete(meme: Meme) {
    const confirmed = await confirmAlert({
      title: `Delete “${meme.name}”?`,
      message: "The image is moved to the Trash and removed from your library.",
      icon: Icon.Trash,
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await deleteMeme(meme.id);
      await showToast({
        style: Toast.Style.Success,
        title: "Deleted",
        message: meme.name,
      });
      revalidate();
    } catch (err) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't delete",
        message: errorMessage(err),
      });
    }
  }

  return (
    <Grid
      columns={columns}
      fit={Grid.Fit.Fill}
      aspectRatio="1"
      isLoading={isLoading}
      filtering // built-in fuzzy match across each item's title + keywords
      onSelectionChange={setSelected}
      searchBarPlaceholder="Search by name or keyword…"
      searchBarAccessory={
        <Grid.Dropdown
          tooltip="Thumbnail Size"
          storeValue
          onChange={(value) => setColumns(parseInt(value, 10))}
        >
          <Grid.Dropdown.Item title="Medium" value="5" />
          <Grid.Dropdown.Item title="Large" value="3" />
          <Grid.Dropdown.Item title="Small" value="8" />
        </Grid.Dropdown>
      }
    >
      {error ? (
        <Grid.EmptyView
          icon={Icon.Warning}
          title="Couldn't load your library"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Rebuild Index"
                icon={Icon.ArrowClockwise}
                onAction={rebuildIndex}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      ) : !isLoading && memes && memes.length === 0 ? (
        <Grid.EmptyView
          icon={Icon.Image}
          title="No memes yet"
          description="Copy an image, a GIF, or an X post link, then run Save Meme. Or press ⌘N to save from your clipboard history."
          actions={<ActionPanel>{libraryActions}</ActionPanel>}
        />
      ) : (
        memes?.map((meme) => {
          const isGif = meme.file.toLowerCase().endsWith(".gif");
          return (
            <Grid.Item
              key={meme.id}
              id={meme.id}
              // Only the selected GIF uses the original file, so it plays. The
              // others show small static thumbnails, so the grid stays fast.
              content={{
                source:
                  isGif && meme.id === selected
                    ? meme.path
                    : (meme.thumbnail ?? meme.path),
              }}
              title={meme.name}
              subtitle={meme.keywords.join(", ")}
              keywords={meme.keywords}
              accessory={
                isGif ? { icon: Icon.Play, tooltip: "Animated GIF" } : undefined
              }
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    {primaryAction === "copy" ? (
                      <>
                        <CopyAction meme={meme} />
                        <PasteAction meme={meme} />
                      </>
                    ) : (
                      <>
                        <PasteAction meme={meme} />
                        <CopyAction meme={meme} />
                      </>
                    )}
                    <AddTextAction meme={meme} />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <Action.ShowInFinder
                      path={meme.path}
                      shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                    />
                    <Action.Push
                      title="Edit Details"
                      icon={Icon.Pencil}
                      shortcut={Keyboard.Shortcut.Common.Edit}
                      target={<EditMemeForm meme={meme} onSaved={revalidate} />}
                    />
                    <Action
                      title="Delete from Library"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      shortcut={{ modifiers: ["ctrl"], key: "x" }}
                      onAction={() => confirmAndDelete(meme)}
                    />
                  </ActionPanel.Section>
                  {libraryActions}
                  <Action
                    title="Open Extension Preferences"
                    icon={Icon.Gear}
                    onAction={openExtensionPreferences}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </Grid>
  );
}

function PasteAction({ meme }: { meme: Meme }) {
  return (
    <Action
      title="Paste to Frontmost App"
      icon={Icon.Clipboard}
      onAction={async () => {
        await Clipboard.paste(imageClipboardContent(meme.path));
        await markUsed(meme.id);
      }}
    />
  );
}

/** Leaves the meme on the clipboard for a manual ⌘V. */
function CopyAction({ meme }: { meme: Meme }) {
  return (
    <Action
      title="Copy to Clipboard"
      icon={Icon.CopyClipboard}
      shortcut={{ modifiers: ["cmd", "opt", "shift"], key: "c" }}
      onAction={async () => {
        await Clipboard.copy(imageClipboardContent(meme.path));
        await markUsed(meme.id);
        await showHUD("Copied to clipboard");
      }}
    />
  );
}

/**
 * Opens a native editor window: type a caption, drag it into place, pick a
 * font and colors, then press ⌘↩. The editor saves a copy (every GIF frame
 * keeps the text; the original meme does not change) and copies it.
 */
function AddTextAction({ meme }: { meme: Meme }) {
  return (
    <Action
      title="Add Text"
      icon={Icon.Text}
      shortcut={{ modifiers: ["cmd"], key: "t" }}
      onAction={async () => {
        // Suspended keeps this command loaded while the editor is open, so the
        // HUD below still shows.
        await closeMainWindow({ popToRootType: PopToRootType.Suspended });
        try {
          const copied = await addText(
            meme.path,
            join(environment.supportPath, "with-text"),
          );
          if (copied) {
            await markUsed(meme.id);
            await showHUD("Copied meme with text");
          }
        } catch (error) {
          await showHUD(`Could not add text: ${errorMessage(error)}`);
        }
        // Raycast stays on this command after a suspended close.
        await popToRoot();
      }}
    />
  );
}

/**
 * Imports a Meme Library folder (the extension this one replaced in the
 * Store), so its users keep their memes, titles, tags, and use counts.
 */
function ImportForm({ onImported }: { onImported: () => void }) {
  const { pop } = useNavigation();
  const memeLibrary = join(homedir(), "Memes");
  return (
    <Form
      navigationTitle="Import from Meme Library"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Import"
            icon={Icon.Download}
            onSubmit={async (values: { from: string[] }) => {
              const from = values.from[0];
              if (!from) {
                await showToast({
                  style: Toast.Style.Failure,
                  title: "Choose your Meme Library folder",
                });
                return;
              }
              const toast = await showToast({
                style: Toast.Style.Animated,
                title: "Importing memes…",
              });
              try {
                const { added, updated, skipped, failed } =
                  await importMemeLibrary({
                    from,
                    folder: ensureLibraryDir(),
                    thumbnails: getThumbnailDir(),
                  });
                toast.style = Toast.Style.Success;
                toast.title = `Imported ${added} meme${added === 1 ? "" : "s"}`;
                toast.message = [
                  updated > 0 ? `${updated} got new keywords` : "",
                  skipped > 0 ? `${skipped} already in MemeStash` : "",
                  failed > 0 ? `${failed} could not be read` : "",
                ]
                  .filter(Boolean)
                  .join(" · ");
                onImported();
                pop();
              } catch (error) {
                await toast.hide();
                await showFailureToast(error, { title: "Could not import" });
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Copies the memes in your Meme Library folder into MemeStash, with their titles, tags, and use counts. The Meme Library folder does not change. Memes already in MemeStash keep their names and get any missing tags." />
      <Form.FilePicker
        id="from"
        title="Meme Library Folder"
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
        defaultValue={existsSync(memeLibrary) ? [memeLibrary] : []}
      />
    </Form>
  );
}

type HistoryEntry = { offset: number; source: Source; label: string };

function describe(source: Source): string {
  if (source.kind === "url") {
    return source.url.startsWith("data:") ? "Embedded image" : source.url;
  }
  if (source.kind === "file") return source.path;
  return "Copied image (static)";
}

/** Save one of the last 6 clipboard entries, for memes copied a while ago. */
function ClipboardHistory({ onSave }: { onSave: () => void }) {
  const { pop } = useNavigation();
  const { data = [], isLoading } = usePromise(async () => {
    const entries: HistoryEntry[] = [];
    for (let offset = 0; offset <= 5; offset++) {
      const source = await readClipboardSource(offset, true).catch(
        (): Source => ({ kind: "none" }),
      );
      if (source.kind !== "none") {
        entries.push({ offset, source, label: describe(source) });
      }
    }
    return entries;
  });

  return (
    <List
      isLoading={isLoading}
      navigationTitle="Save from Clipboard History"
      searchBarPlaceholder="Search your last 6 clipboard entries"
    >
      <List.EmptyView
        icon={Icon.Clipboard}
        title="No images in your last 6 clipboard entries"
      />
      {data.map((entry) => (
        <List.Item
          key={entry.offset}
          icon={
            entry.source.kind === "file"
              ? { fileIcon: entry.source.path }
              : Icon.Image
          }
          title={entry.label}
          accessories={[
            { text: entry.offset === 0 ? "Current" : `${entry.offset} back` },
          ]}
          actions={
            <ActionPanel>
              <Action
                title="Save to MemeStash"
                icon={Icon.Download}
                onAction={async () => {
                  const toast = await showToast({
                    style: Toast.Style.Animated,
                    title: "Saving meme…",
                  });
                  try {
                    const { duplicate } = await saveSource(entry.source);
                    toast.style = Toast.Style.Success;
                    toast.title = duplicate
                      ? "Already in MemeStash"
                      : "Saved to MemeStash";
                    onSave();
                    pop();
                  } catch (error) {
                    toast.style = Toast.Style.Failure;
                    toast.title = "Could not save meme";
                    toast.message = errorMessage(error);
                  }
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
