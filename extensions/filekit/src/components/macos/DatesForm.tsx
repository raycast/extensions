import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { lstat } from "node:fs/promises";
import { useState } from "react";
import { changeComment, changeDates } from "../../lib/actions/metadata-flows";
import { readComment } from "../../lib/macos/metadata";
import { showFailure } from "../../lib/feedback";
import type { Preferences } from "../../lib/prefs";

/** Changes the created and/or modified date of the selection. Undo restores the old dates. */
export function DatesForm({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const { pop } = useNavigation();
  const { data } = usePromise(async (p: string) => lstat(p), [paths[0]]);
  const [created, setCreated] = useState(false);
  const [modified, setModified] = useState(true);
  if (!data) return <Form isLoading />;
  return (
    <Form
      navigationTitle={`Dates: ${paths.length === 1 ? paths[0].split("/").pop() : `${paths.length} items`}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Change Dates"
            icon={Icon.Calendar}
            onSubmit={async (v: { created: Date | null; modified: Date | null }) => {
              try {
                await changeDates(
                  paths,
                  {
                    ...(created && v.created ? { createdMs: v.created.getTime() } : {}),
                    ...(modified && v.modified ? { modifiedMs: v.modified.getTime() } : {}),
                  },
                  prefs,
                );
                pop();
              } catch (e) {
                await showFailure(e);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Checkbox id="useModified" label="Change the modified date" value={modified} onChange={setModified} />
      {modified && <Form.DatePicker id="modified" title="Modified" defaultValue={data.mtime} />}
      <Form.Checkbox id="useCreated" label="Change the created date" value={created} onChange={setCreated} />
      {created && <Form.DatePicker id="created" title="Created" defaultValue={data.birthtime} />}
      <Form.Description text="Undo restores the previous dates." />
    </Form>
  );
}

export function CommentForm({ path, initial, prefs }: { path: string; initial: string; prefs: Preferences }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle="Finder Comment"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Comment"
            onSubmit={async (v: { comment: string }) => {
              await changeComment(path, v.comment, prefs).catch(showFailure);
              pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="comment"
        title="Comment"
        defaultValue={initial}
        info="Shown in Finder's Get Info window and searchable with Spotlight."
      />
    </Form>
  );
}

/** Loads the current comment, then shows the form. */
export function CommentGate({ path, prefs }: { path: string; prefs: Preferences }) {
  const { data, isLoading } = usePromise(readComment, [path]);
  if (isLoading || data === undefined) return <Form isLoading />;
  return <CommentForm path={path} initial={data} prefs={prefs} />;
}
