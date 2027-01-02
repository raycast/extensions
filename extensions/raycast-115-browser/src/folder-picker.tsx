import { Action, ActionPanel, Form, Icon, List, Toast, showToast, useNavigation } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { createFolder, DriveError, listLive } from "./drive";
import { sessionStore, webSession } from "./session";
import type { Destination } from "./session-store";

type Props = { uid: string; onSelect: (folder?: Destination) => void };

export function FolderPicker({ initial, ...props }: Props & { initial?: Destination }) {
  const root = { id: "0", path: "我的网盘" };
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
  const [folders, setFolders] = useState<Array<Destination & { name: string }>>([]);
  const [next, setNext] = useState<number>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Destination>();
  const [createError, setCreateError] = useState<string>();
  const active = useRef(false);
  const loading = useRef(false);
  const saving = useRef(false);

  async function load(offset: number) {
    if (loading.current) return;
    loading.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const page = await listLive(await webSession(uid), current.id, offset, 100);
      if (!active.current) return;
      if (!offset && page.trail) restore(page.trail);
      const path = page.trail?.at(-1)?.path ?? current.path;
      const children = page.items
        .filter((item) => item.folder)
        .map((item) => ({
          name: item.name,
          id: item.id,
          path: path + " / " + item.name,
        }));
      setFolders((old) => (offset ? [...old, ...children] : children));
      setNext(page.next);
    } catch (err) {
      setError(err instanceof DriveError ? err.message : "读取目录失败，请重试。");
    } finally {
      loading.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    active.current = true;
    void load(0);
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
      const message = err instanceof DriveError ? err.message : "无法记住保存目录，请重试。";
      if (creating) setCreateError(message);
      else await showToast({ style: Toast.Style.Failure, title: message });
    } finally {
      saving.current = false;
      if (creating) setBusy(false);
    }
  }

  function cancelCreate() {
    if (saving.current) return;
    setCreating(false);
    setCreated(undefined);
    setCreateError(undefined);
    void load(0);
  }

  if (creating)
    return (
      <Form
        navigationTitle="新建文件夹"
        enableDrafts={false}
        isLoading={busy}
        actions={
          <ActionPanel>
            <Action.SubmitForm
              title={created ? "选为保存目录" : "创建并选为保存目录"}
              onSubmit={({ name }: { name: string }) => {
                setBusy(true);
                setCreateError(undefined);
                return choose(created, created ? undefined : (name ?? ""));
              }}
            />
            <Action
              title="返回当前目录"
              onAction={cancelCreate}
              icon={Icon.ArrowLeft}
              shortcut={{ modifiers: ["cmd"], key: "arrowLeft" }}
            />
          </ActionPanel>
        }
      >
        <Form.Description title="所在目录" text={current.path} />
        {created ? (
          <Form.Description title="已创建" text={created.path} />
        ) : (
          <Form.TextField id="name" title="文件夹名称" placeholder="输入名称，回车创建并选中" autoFocus />
        )}
        {createError && <Form.Description text={createError} />}
      </Form>
    );

  const create = !busy && !error && (
    <Action
      title="新建文件夹"
      icon={Icon.NewFolder}
      shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
      onAction={() => setCreating(true)}
    />
  );
  const parent = up && <Action title="返回上一级" onAction={up} shortcut={{ modifiers: ["cmd"], key: "arrowUp" }} />;
  return (
    <List navigationTitle={current.path} isLoading={busy} searchBarPlaceholder="筛选已加载的文件夹…">
      <List.Section title={current.path}>
        {error ? (
          <List.Item
            title={error}
            icon={Icon.ExclamationMark}
            actions={
              <ActionPanel>
                <Action title="重新读取" onAction={() => load(0)} />
                {parent}
              </ActionPanel>
            }
          />
        ) : (
          <List.Item
            title="保存到当前文件夹"
            icon={Icon.CheckCircle}
            actions={
              <ActionPanel>
                <Action title="选择当前文件夹" onAction={() => choose(current)} />
                {create}
                {parent}
              </ActionPanel>
            }
          />
        )}
        {create && (
          <List.Item
            title="新建文件夹"
            icon={Icon.NewFolder}
            accessories={[{ text: "⇧⌘N" }]}
            actions={
              <ActionPanel>
                {create}
                {parent}
              </ActionPanel>
            }
          />
        )}
        {up && (
          <List.Item
            title="返回上一级"
            icon={Icon.ArrowUp}
            actions={
              <ActionPanel>
                {parent}
                {create}
              </ActionPanel>
            }
          />
        )}
        <List.Item
          title="使用 115 默认云下载目录"
          icon={Icon.Cloud}
          actions={
            <ActionPanel>
              <Action title="恢复默认目录" onAction={() => choose()} />
              {create}
              {parent}
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="子文件夹">
        {folders.map((folder) => (
          <List.Item
            key={folder.id}
            icon={Icon.Folder}
            title={folder.name}
            actions={
              <ActionPanel>
                <Action title="打开文件夹" onAction={() => enter(folder)} />
                <Action
                  title="保存到此文件夹"
                  onAction={() => choose(folder)}
                  shortcut={{ modifiers: ["cmd"], key: "return" }}
                />
                {create}
                {parent}
              </ActionPanel>
            }
          />
        ))}
        {next !== undefined && !busy && !error && (
          <List.Item
            title="加载更多"
            icon={Icon.ArrowDown}
            actions={
              <ActionPanel>
                <Action title="加载更多" onAction={() => load(next)} />
                {create}
                {parent}
              </ActionPanel>
            }
          />
        )}
      </List.Section>
    </List>
  );
}
