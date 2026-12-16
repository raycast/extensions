import { Action, ActionPanel, Form, Icon, trash, useNavigation } from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { homedir } from "node:os";
import { basename, dirname } from "node:path";
import { useRef } from "react";
import { editContext, editedTags, finderInfo, tagChoices, tagColorCode, tagName } from "$lib/voyager/finder-info";
import { readEditRetry, runEntryOperation, validItemName, type FileSelection } from "$lib/voyager/operations";
import { tagColor } from "$lib/voyager/tag-colors";
import { useFileOperation } from "./use-file-operation";

type Props = {
  mode: "rename" | "edit";
  source: FileSelection;
  directory: FileSelection;
  onMutated: () => void;
};

type Values = { name: string; tags: string[]; comment: string };

async function loadEdit(source: FileSelection) {
  const [info, context] = await Promise.all([finderInfo(source).catch(() => null), editContext(source.path)]);
  if (!info) return null;
  return { info, kind: context.kind, choices: tagChoices(info.tags, context.sidebarTags) };
}

function displayPath(path: string) {
  const home = homedir();
  return path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

export function EditItem({ mode, source, directory, onMutated }: Props) {
  const { pop } = useNavigation();
  const perform = useFileOperation(onMutated, pop);
  const { data: loaded, isLoading } = usePromise(loadEdit, [source], { execute: mode === "edit" });
  const retry = useRef<Awaited<ReturnType<typeof readEditRetry>>>(undefined);
  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { name: basename(source.path) },
    validation: {
      name: (name) => (validItemName(name ?? "") ? undefined : "Enter a name without slashes or colons."),
    },
    onSubmit: ({ name, tags, comment }) => {
      if (mode === "rename") {
        return perform(mode, () => runEntryOperation(source, { kind: mode, directory, name }, trash));
      }
      if (!loaded) return false;
      return perform(mode, async () => {
        const current = retry.current ?? { source, before: loaded.info };
        const after = { tags: editedTags(tags, loaded.choices), comment };
        const edit = { kind: mode, directory, name, before: current.before, after } as const;
        const outcome = await runEntryOperation(current.source, edit, trash);
        if (outcome === "edit_unconfirmed") {
          retry.current = (await readEditRetry(current.source, edit)) ?? current;
        }
        return outcome;
      });
    },
  });

  const title = mode === "rename" ? "Rename" : "Edit";
  return (
    <Form
      navigationTitle={title}
      isLoading={isLoading}
      actions={
        mode === "rename" || loaded ? (
          <ActionPanel>
            <Action.SubmitForm
              title={mode === "rename" ? "Rename" : "Save Changes"}
              icon={mode === "rename" ? Icon.TextCursor : Icon.Checkmark}
              onSubmit={handleSubmit}
            />
          </ActionPanel>
        ) : undefined
      }
    >
      <Form.TextField {...itemProps.name} title="Name" placeholder="Project Notes" autoFocus />
      {loaded === null ? (
        <Form.Description text="Couldn’t read the tags and comment. Go back and check the item’s permissions." />
      ) : null}
      {loaded?.kind ? <Form.Description title="Kind" text={loaded.kind} /> : null}
      {mode === "edit" ? <Form.Description title="Where" text={displayPath(dirname(source.path))} /> : null}
      {loaded ? (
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
          <Form.TextArea
            id="comment"
            title="Finder Comment"
            placeholder="Add a note about this item"
            defaultValue={loaded.info.comment}
          />
        </>
      ) : null}
    </Form>
  );
}
