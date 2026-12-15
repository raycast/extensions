import { Action, ActionPanel, Form, Icon, trash, useNavigation } from "@raycast/api";
import { homedir } from "node:os";
import { basename, dirname } from "node:path";
import { useEffect, useState } from "react";
import {
  editContext,
  editedTags,
  finderInfo,
  tagChoices,
  tagColorCode,
  tagName,
  type FinderInfo,
} from "$lib/voyager/finder-info";
import { runEntryOperation, validItemName, type FileSelection } from "$lib/voyager/operations";
import { tagColor } from "$lib/voyager/tag-colors";
import { useFileOperation } from "./use-file-operation";

type Props = {
  mode: "rename" | "edit";
  source: FileSelection;
  directory: FileSelection;
  onMutated: () => void;
};

type Loaded = { info: FinderInfo | null; kind: string; choices: string[] };

function displayPath(path: string) {
  const home = homedir();
  return path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

export function EditItem({ mode, source, directory, onMutated }: Props) {
  const { pop } = useNavigation();
  const perform = useFileOperation(onMutated, pop);
  const [error, setError] = useState<string>();
  const [loaded, setLoaded] = useState<Loaded>();
  useEffect(() => {
    if (mode !== "edit") return;
    let active = true;
    void Promise.all([finderInfo(source).catch(() => null), editContext(source.path)]).then(([info, context]) => {
      if (active) setLoaded({ info, kind: context.kind, choices: tagChoices(info?.tags ?? [], context.sidebarTags) });
    });
    return () => {
      active = false;
    };
  }, [mode, source]);

  async function submit({ name, tags, comment }: { name: string; tags: string[]; comment: string }) {
    if (!validItemName(name)) {
      setError("Enter a name without slashes or colons.");
      return;
    }
    if (mode === "rename") {
      await perform(mode, () => runEntryOperation(source, { kind: mode, directory, name }, trash));
    } else if (loaded?.info) {
      const before = loaded.info;
      const after = { tags: editedTags(tags, loaded.choices), comment };
      await perform(mode, () => runEntryOperation(source, { kind: mode, directory, name, before, after }, trash));
    }
  }

  const title = mode === "rename" ? "Rename" : "Edit";
  if (loaded?.info === null) {
    return (
      <Form navigationTitle={title}>
        <Form.Description text="Couldn’t read the tags and comment. Go back and check the item’s permissions." />
      </Form>
    );
  }
  const ready = mode === "rename" || loaded !== undefined;
  return (
    <Form
      navigationTitle={title}
      isLoading={!ready}
      actions={
        ready ? (
          <ActionPanel>
            <Action.SubmitForm title={mode === "rename" ? "Rename" : "Save Changes"} onSubmit={submit} />
          </ActionPanel>
        ) : undefined
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        autoFocus
        defaultValue={basename(source.path)}
        error={error}
        onChange={() => setError(undefined)}
      />
      {mode === "edit" && loaded?.kind ? <Form.Description title="Kind" text={loaded.kind} /> : null}
      {mode === "edit" ? <Form.Description title="Where" text={displayPath(dirname(source.path))} /> : null}
      {loaded?.info ? (
        <>
          <Form.Separator />
          <Form.TagPicker id="tags" title="Tags" defaultValue={loaded.info.tags.map(tagName)}>
            {loaded.choices.map((tag) => (
              <Form.TagPicker.Item
                key={tagName(tag)}
                value={tagName(tag)}
                title={tagName(tag)}
                icon={{ source: Icon.CircleFilled, tintColor: tagColor(tagColorCode(tag)) }}
              />
            ))}
          </Form.TagPicker>
          <Form.Separator />
          <Form.TextArea id="comment" title="Finder Comment" defaultValue={loaded.info.comment} />
        </>
      ) : null}
    </Form>
  );
}
