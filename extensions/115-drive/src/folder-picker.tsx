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
  const busy = isLoading;
  const error = failure && displayError(failure);
  const active = useRef(false);
  const saving = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  function selected(folder?: Destination) {
    onSelect(folder);
    pop();
  }

  async function choose(folder?: Destination) {
    if (saving.current) return;
    saving.current = true;
    try {
      await webSession(uid);
      if (!active.current) return;
      await sessionStore.setDestination(uid, folder && { id: folder.id, path: folder.path });
      if (active.current) selected(folder);
    } catch (err) {
      await reportFailure(err);
    } finally {
      saving.current = false;
    }
  }

  const create = !busy && !error && (
    <Action.Push
      title="New Folder"
      icon={Icon.NewFolder}
      shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
      target={<NewFolder uid={uid} current={current} onSelect={selected} refresh={() => void revalidate()} />}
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

function NewFolder({ uid, current, onSelect, refresh }: Props & { current: Destination; refresh: () => void }) {
  const { pop } = useNavigation();
  const [savingForm, setSavingForm] = useState(false);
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
  async function submit(name: string) {
    if (saving.current) return;
    saving.current = true;
    try {
      let folder = created;
      if (!folder) {
        const session = await webSession(uid);
        if (!active.current) return;
        const child = await createFolder(session, current.id, name);
        folder = { id: child.id, path: current.path + " / " + child.name };
        if (!active.current) {
          refresh();
          return;
        }
        setCreated(folder);
      }
      await webSession(uid);
      if (!active.current) return;
      await sessionStore.setDestination(uid, folder);
      if (!active.current) return;
      pop();
      onSelect(folder);
    } catch (err) {
      refresh();
      setCreateError(err instanceof DriveError ? err.message : "Could not save the destination. Try again.");
    } finally {
      saving.current = false;
      setSavingForm(false);
    }
  }

  return (
    <Form
      navigationTitle="New Folder"
      enableDrafts={false}
      isLoading={savingForm}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={Icon.Checkmark}
            title={created ? "Select Folder" : "Create and Select Folder"}
            onSubmit={({ name }: { name: string }) => {
              setSavingForm(true);
              setCreateError(undefined);
              return submit(name ?? "");
            }}
          />
          <Action
            title="Back to Current Folder"
            onAction={pop}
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
}
