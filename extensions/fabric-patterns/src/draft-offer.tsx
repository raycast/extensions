import { Action, Form, Icon } from "@raycast/api";
import { shortTime } from "./deliver";
import type { Draft } from "./use-draft";

// What every editor shows for a draft left by an earlier visit, so all of them offer it the same way.

export const restoreDraftAction = <V,>(draft: Draft<V>, restore: (values: V) => void) => (
  <Action
    title={`Restore Draft from ${shortTime(draft.savedAt)}`}
    icon={Icon.Undo}
    shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
    onAction={() => restore(draft.values)}
  />
);

export const draftNote = (draft: Draft<unknown>) => (
  <Form.Description
    title="Draft"
    text={`You have an unsaved draft from ${shortTime(draft.savedAt)}. Restore it from the Actions menu (⇧⌘R). Until you do, new typing isn't kept as a draft; saving replaces it.`}
  />
);
