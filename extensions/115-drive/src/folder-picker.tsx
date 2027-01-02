import { Action, ActionPanel, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { createFolder, DriveError, listLive } from "./drive";
import { useFolderPages } from "./use-folder-pages";
import { displayError, reportFailure, sessionStore, webSession } from "./session";
import type { Destination } from "./session-store";

type Props = { uid: string; onSelect: (folder?: Destination) => void };

export function FolderPicker({ initial, ...props }: Props & { initial?: Destination }) {
  const root = { id: "0", path: "My Drive" };
  const [trail, setTrail] = useState<Destination[]>(initial && initial.id !== "0" ? [root, initial] : [root]);
  const current = trail[trail.length - 1];
  return (
    <FolderLevel
      key={current.id}
      {...props}
      current={current}
      restore={setTrail}
      up={trail.length > 1 ? () => setTrail(trail.slice(0, -1)) : undefined}
      enter={(folder) => setTrail([...trail, folder])}
    />
  );
}

function FolderLevel({
  uid,
  onSelect,
  current,
  up,
  enter,
  restore,
}: Props & {
  restore: (trail: Destination[]) => void;
  current: Destination;
  up?: () => void;
  enter: (folder: Destination) => void;
}) {
  const { pop } = useNavigation();
  const {
    items,
    isLoading,
    pagination,
    revalidate,
    error: failure,
  } = useFolderPages(current.id, async (id, offset) => listLive(await webSession(uid), id, offset, 100), restore);
  const folders = items
    .filter((item) => item.folder)
    .map((item) => ({ id: item.id, name: item.name, path: current.path + " / " + item.name }));
  const [savingForm, setSavingForm] = useState(false);
  const busy = isLoading || savingForm;
  const error = failure && displayError(failure);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Destination>();
  const [createError, setCreateError] = useState<string>();
  const active = useRef(false);
  const saving = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function choose(folder?: Destination, newName?: string) {
    if (saving.current) return;
    saving.current = true;
    try {
      const session = await webSession(uid);
      if (newName !== undefined) {
        const child = await createFolder(session, current.id, newName);
        if (!active.current) return;
        folder = { id: child.id, path: current.path + " / " + child.name };
        setCreated(folder);
        await webSession(uid);
      }
      await sessionStore.setDestination(uid, folder && { id: folder.id, path: folder.path });
      if (!active.current) return;
      onSelect(folder);
      pop();
    } catch (err) {
      const message = err instanceof DriveError ? err.message : "Could not save the destination. Try again.";
      if (creating) setCreateError(message);
      else await reportFailure(err);
    } finally {
      saving.current = false;
      if (creating) setSavingForm(false);
    }
  }

  function cancelCreate() {
    if (saving.current) return;
    setCreating(false);
    setCreated(undefined);
    setCreateError(undefined);
    void revalidate();
  }

  if (creating)
    return (
      <Form
        navigationTitle="New Folder"
        enableDrafts={false}
        isLoading={busy}
        actions={
          <ActionPanel>
            <Action.SubmitForm
              icon={Icon.Checkmark}
              title={created ? "Select Folder" : "Create and Select Folder"}
              onSubmit={({ name }: { name: string }) => {
                setSavingForm(true);
                setCreateError(undefined);
                return choose(created, created ? undefined : (name ?? ""));
              }}
            />
            <Action
              title="Back to Current Folder"
              onAction={cancelCreate}
              icon={Icon.ArrowLeft}
              shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
            />
          </ActionPanel>
        }
      >
        <Form.Description title="Parent Folder" text={current.path} />
        {created ? (
          <Form.Description title="Created" text={created.path} />
        ) : (
          <Form.TextField id="name" title="Folder Name" placeholder="Enter a folder name" autoFocus />
        )}
        {createError && <Form.Description text={createError} />}
      </Form>
    );

  const create = !busy && !error && (
    <Action
      title="New Folder"
      icon={Icon.NewFolder}
      shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
      onAction={() => setCreating(true)}
    />
  );
  const refresh = (
    <Action
      title="Refresh Folder"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={() => void revalidate()}
    />
  );
  const parent = up && (
    <Action
      icon={Icon.ArrowUp}
      title="Go up One Level"
      onAction={up}
      shortcut={{ modifiers: ["cmd"], key: "arrowUp" }}
    />
  );
  return (
    <List navigationTitle={current.path} isLoading={busy} searchBarPlaceholder="Filter loaded folders…">
      <List.Section title={current.path}>
        {error ? (
          <List.Item
            title={error}
            icon={Icon.ExclamationMark}
            actions={
              <ActionPanel>
                <Action icon={Icon.ArrowClockwise} title="Retry" onAction={() => void revalidate()} />
                {parent}
              </ActionPanel>
            }
          />
        ) : (
          <List.Item
            title="Save to Current Folder"
            icon={Icon.CheckCircle}
            actions={
              <ActionPanel>
                <Action icon={Icon.CheckCircle} title="Select Current Folder" onAction={() => choose(current)} />
                {create}
                {parent}
                {refresh}
              </ActionPanel>
            }
          />
        )}
        {create && (
          <List.Item
            title="New Folder"
            icon={Icon.NewFolder}
            accessories={[{ text: "⇧⌘N" }]}
            actions={
              <ActionPanel>
                {create}
                {parent}
                {refresh}
              </ActionPanel>
            }
          />
        )}
        {up && (
          <List.Item
            title="Go Up One Level"
            icon={Icon.ArrowUp}
            actions={
              <ActionPanel>
                {parent}
                {create}
                {refresh}
              </ActionPanel>
            }
          />
        )}
        <List.Item
          title="Use Default Download Folder"
          icon={Icon.Cloud}
          actions={
            <ActionPanel>
              <Action icon={Icon.Cloud} title="Restore Default Folder" onAction={() => choose()} />
              {create}
              {parent}
              {refresh}
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Subfolders">
        {folders.map((folder) => (
          <List.Item
            key={folder.id}
            icon={Icon.Folder}
            title={folder.name}
            actions={
              <ActionPanel>
                <Action icon={Icon.Folder} title="Open Folder" onAction={() => enter(folder)} />
                <Action icon={Icon.CheckCircle} title="Save to This Folder" onAction={() => choose(folder)} />
                {create}
                {parent}
                {refresh}
              </ActionPanel>
            }
          />
        ))}
        {pagination?.hasMore && !busy && !error && (
          <List.Item
            title="Load More"
            icon={Icon.ArrowDown}
            actions={
              <ActionPanel>
                <Action icon={Icon.ArrowDown} title="Load More" onAction={pagination.onLoadMore} />
                {create}
                {parent}
                {refresh}
              </ActionPanel>
            }
          />
        )}
      </List.Section>
    </List>
  );
}
