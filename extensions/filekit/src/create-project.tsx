import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo } from "react";
import { ProjectForm, SaveScaffoldForm, ScaffoldEditorForm } from "./components/ProjectForms";
import { useTargetFolder } from "./hooks/useTargetFolder";
import { describeError } from "./lib/errors";
import { describeTarget } from "./lib/finder/context";
import { getSelection } from "./lib/finder/selection";
import { getPrefs } from "./lib/prefs";
import { BUILT_IN_SCAFFOLDS } from "./lib/scaffold/builtin";
import { createScaffoldStore } from "./lib/scaffold/engine";
import { SCAFFOLD_TEXT_EXAMPLE } from "./lib/scaffold/text";
import type { Scaffold } from "./lib/scaffold/types";
import { raycastStorage } from "./lib/storage/kv";
import { lstat } from "node:fs/promises";

async function selectedFolder(): Promise<string | undefined> {
  try {
    const [first] = await getSelection();
    return first && (await lstat(first)).isDirectory() ? first : undefined;
  } catch {
    return undefined;
  }
}

function filesMarkdown(s: Scaffold): string {
  const lines = [
    ...(s.folders ?? []).map((f) => `📁 ${f}/`),
    ...s.files.map((f) => `📄 ${f.path}${f.executable ? "  (executable)" : ""}`),
  ];
  return `**${s.name}**\n\n${s.description}\n\n\`\`\`\n${lines.slice(0, 80).join("\n")}${lines.length > 80 ? "\n…" : ""}\n\`\`\``;
}

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  const target = useTargetFolder(prefs.defaultFolder);
  const store = useMemo(() => createScaffoldStore(raycastStorage), []);
  const custom = usePromise(() => store.read());
  const selected = usePromise(selectedFolder, [], { onError: () => undefined });

  if (target.error) {
    const { title, message } = describeError(target.error);
    return (
      <List>
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
          title={title}
          description={message}
        />
      </List>
    );
  }
  const dir = target.data?.path;
  const where = target.data ? describeTarget(target.data) : "…";

  const saveAction = selected.data && (
    <Action.Push
      title="Save Selected Folder as Template"
      icon={Icon.SaveDocument}
      shortcut={Keyboard.Shortcut.Common.Save}
      target={<SaveScaffoldForm dir={selected.data} onSaved={() => void custom.revalidate()} />}
    />
  );

  const newTemplateActions = (
    <>
      <Action.Push
        title="New Project Template"
        icon={Icon.Plus}
        shortcut={Keyboard.Shortcut.Common.New}
        target={<ScaffoldEditorForm onSaved={() => void custom.revalidate()} />}
      />
      <Action.Push
        title="Save a Folder as Template…"
        icon={Icon.SaveDocument}
        target={<SaveScaffoldForm dir={selected.data} onSaved={() => void custom.revalidate()} />}
      />
    </>
  );

  const item = (s: Scaffold) => (
    <List.Item
      key={s.id}
      title={s.name}
      subtitle={s.description}
      icon={s.builtIn ? Icon.Hammer : Icon.Folder}
      detail={<List.Item.Detail markdown={filesMarkdown(s)} />}
      actions={
        dir && (
          <ActionPanel>
            <Action.Push
              title="Create Project"
              icon={Icon.Hammer}
              target={<ProjectForm scaffold={s} dir={dir} prefs={prefs} />}
            />
            {s.builtIn ? (
              <Action.Push
                title="Customize as My Template"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Duplicate}
                target={<ScaffoldEditorForm initial={s} onSaved={() => void custom.revalidate()} />}
              />
            ) : (
              <Action.Push
                title="Edit Template"
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={<ScaffoldEditorForm initial={s} onSaved={() => void custom.revalidate()} />}
              />
            )}
            {newTemplateActions}
            {saveAction}
            {!s.builtIn && (
              <Action
                title="Delete Template"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={async () => {
                  if (
                    await confirmAlert({
                      title: `Delete “${s.name}”?`,
                      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
                    })
                  ) {
                    await custom.mutate(store.update((list) => list.filter((x) => x.id !== s.id)));
                  }
                }}
              />
            )}
          </ActionPanel>
        )
      }
    />
  );

  return (
    <List
      isLoading={target.isLoading || custom.isLoading}
      isShowingDetail
      navigationTitle="Create Project"
      searchBarPlaceholder={`Project templates — creating in ${where}`}
    >
      {(custom.data?.length ?? 0) > 0 && <List.Section title="Your Templates">{custom.data?.map(item)}</List.Section>}
      <List.Section title="Built-in" subtitle={where}>
        {BUILT_IN_SCAFFOLDS.map(item)}
      </List.Section>
      <List.Section title="Make Your Own">
        <List.Item
          title="New Project Template…"
          subtitle="Write the files as text"
          icon={Icon.Plus}
          detail={
            <List.Item.Detail
              markdown={"Write each file after a `--- path` line:\n\n```\n" + SCAFFOLD_TEXT_EXAMPLE + "```"}
            />
          }
          actions={
            <ActionPanel>
              <Action.Push
                title="New Project Template"
                icon={Icon.Plus}
                target={<ScaffoldEditorForm onSaved={() => void custom.revalidate()} />}
              />
            </ActionPanel>
          }
        />
        <List.Item
          title="Save a Folder as Template…"
          subtitle={selected.data ? `Selected: ${selected.data.split("/").pop()}` : "Pick any folder"}
          icon={Icon.SaveDocument}
          detail={
            <List.Item.Detail markdown="Turns an existing folder into a template. Text files up to 1 MB are saved; .git, node_modules, build output, symlinks and binary files are left out." />
          }
          actions={
            <ActionPanel>
              <Action.Push
                title="Save a Folder as Template"
                icon={Icon.SaveDocument}
                target={<SaveScaffoldForm dir={selected.data} onSaved={() => void custom.revalidate()} />}
              />
            </ActionPanel>
          }
        />
      </List.Section>
    </List>
  );
}
