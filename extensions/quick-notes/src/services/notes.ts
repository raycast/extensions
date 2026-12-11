// What the note actions do: the change itself, and what the user is told about it.
import {
  AI,
  Alert,
  Clipboard,
  Color,
  confirmAlert,
  Icon,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import {
  afterSave,
  autosaveForm,
  DEFAULT_ICON,
  deleteNotes,
  duplicateNote as duplicate,
  openedForm,
  saveForm,
  setSummary,
  togglePinned,
  toggleTag,
  valuesOf,
} from "../lib/edits";
import type { FormSave, FormState, NoteValues } from "../lib/edits";
import { newNoteId } from "../lib/ids";
import type { Note } from "../lib/types";
import { findNoteFile, isFolderAvailable } from "../storage/folder";
import { autoSaveFolder, dataPaths } from "./config";
import { showFailure } from "./feedback";
import { catchUp, change, refreshStore } from "./store";

export interface NoteFormSubmit {
  /** The note the form is about, as it was when editing began. Left out for a note that does not exist yet. */
  original?: Note;
  values: NoteValues;
  /** Called as soon as the note is saved, before the user is told about it. */
  onSaved: (note: Note) => void;
}

export type NoteFormOutcome = "saved" | "title-taken" | "failed";

/** Saves the note form. Asks first when it would undo a change made elsewhere in the meantime. */
export const submitNoteForm = async ({ original, values, onSaved }: NoteFormSubmit): Promise<NoteFormOutcome> => {
  try {
    const attempt = (ifChanged: FormSave["ifChanged"]) =>
      change((draft) => saveForm(draft, { original, values, ifChanged, now: new Date(), newId: newNoteId }));

    let saved = attempt("ask");
    if (saved.result.status === "conflict") {
      const overwrite = await confirmAlert({
        icon: { source: Icon.Warning, tintColor: Color.Orange },
        title: "This note changed while you were editing it",
        message:
          "A sync, Raycast AI or another window changed the same part of this note. " +
          "Overwrite that change with what is in this form, or keep both?",
        primaryAction: { title: "Overwrite", style: Alert.ActionStyle.Destructive },
        dismissAction: { title: "Save as Copy" },
      });
      saved = attempt(overwrite ? "overwrite" : "copy");
    }
    if (saved.result.status !== "saved") {
      return "title-taken";
    }

    const { note, copied } = saved.result;
    onSaved(structuredClone(note));
    await showToast({
      style: Toast.Style.Success,
      title: copied ? "Note Saved as a Copy" : "Note Saved",
      message: (await saved.folder) ?? (copied ? note.title : undefined),
    });
    return "saved";
  } catch (error) {
    await showFailure("Note Not Saved", error);
    return "failed";
  }
};

/** Keeps what is in a note form that is being closed, as far as it was not saved. */
export const autosaveNoteForm = (form: Partial<FormState> & { values: NoteValues; asDraft: boolean }): void => {
  try {
    change((draft) => autosaveForm(draft, { ...form, now: new Date(), newId: newNoteId }));
  } catch (error) {
    console.error("Quick Notes could not keep what was in the note form:", error);
  }
};

export interface OpenNoteForm {
  /** The note the form is about, if it is about one. Its title is not taken as far as this form goes. */
  readonly note: Note | undefined;
  /**
   * Save Note. `shown` is what the form itself holds, if that can differ from what was
   * submitted; `onSaved` is called as soon as the note is saved, before the user is told.
   */
  save(values: NoteValues, options?: { shown?: NoteValues; onSaved?: () => void }): Promise<NoteFormOutcome>;
  /** The form is closed: what it holds and has not saved is kept. */
  close(values: NoteValues, asDraft: boolean): void;
}

/**
 * Opens a note form on `note`, or on a new note that starts with `start` (the title and text
 * the command was given, if any). Saving and closing go through the one object, because what
 * closing has to keep depends on what the form started with and on what was saved before.
 */
export const openNoteForm = (
  note?: Note,
  start: NoteValues = note ? valuesOf(note) : { title: "", icon: DEFAULT_ICON, body: "", tags: [] },
): OpenNoteForm => {
  let form = openedForm(note, start);
  return {
    get note() {
      return form.original;
    },
    save: (values, { shown = values, onSaved } = {}) =>
      submitNoteForm({
        original: form.original,
        values,
        onSaved: (saved) => {
          form = afterSave(form, saved, [values, shown]);
          onSaved?.();
        },
      }),
    close: (values, asDraft) => autosaveNoteForm({ ...form, values, asDraft }),
  };
};

export const deleteNote = async (note: Note): Promise<void> => {
  const confirmed = await confirmAlert({
    icon: { source: Icon.Trash, tintColor: Color.Red },
    title: "Are you sure?",
    message: "Deleting your note cannot be undone.",
    primaryAction: { title: "Confirm", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) {
    return;
  }
  try {
    const { folder } = change((draft) => deleteNotes(draft, [note.id]));
    await showToast({ style: Toast.Style.Success, title: "Deleted Note", message: await folder });
  } catch (error) {
    await showFailure("Note Not Deleted", error);
  }
};

export const deleteAllNotes = async (): Promise<void> => {
  const count = refreshStore().notes.length;
  if (count === 0) {
    return;
  }
  const confirmed = await confirmAlert({
    icon: { source: Icon.Trash, tintColor: Color.Red },
    title: "Delete all notes?",
    message: `This will delete all ${count} notes. A backup is saved first; use Restore Backup to bring them back.`,
    primaryAction: { title: "Delete All", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) {
    return;
  }
  try {
    const { folder } = change(
      (draft) =>
        deleteNotes(
          draft,
          draft.notes.map((note) => note.id),
        ),
      // A copy of everything is kept aside first, apart from the daily one. The user was
      // told so, which is why nothing is deleted when that copy cannot be written.
      { backupLabel: "before-delete-all", backupRequired: true },
    );
    await showToast({ style: Toast.Style.Success, title: "Deleted All Notes", message: await folder });
  } catch (error) {
    await showFailure("Notes Not Deleted", error);
  }
};

export const toggleNoteTag = async (note: Note, tag: string): Promise<void> => {
  try {
    const problem = await change((draft) => toggleTag(draft, note.id, tag)).folder;
    if (problem) {
      await showToast({ style: Toast.Style.Success, title: "Note Saved", message: problem });
    }
  } catch (error) {
    await showFailure("Tag Not Saved", error);
  }
};

export const togglePinNote = async (note: Note): Promise<void> => {
  try {
    change((draft) => togglePinned(draft, note.id));
  } catch (error) {
    await showFailure("Note Not Pinned", error);
  }
};

export const duplicateNote = async (note: Note): Promise<void> => {
  try {
    const { result, folder } = change((draft) => duplicate(draft, note.id, { now: new Date(), newId: newNoteId }));
    if (!result) {
      await showToast({ style: Toast.Style.Failure, title: "Note Not Found", message: "It was deleted meanwhile" });
      return;
    }
    await showToast({ style: Toast.Style.Success, title: "Note Duplicated", message: (await folder) ?? result.title });
  } catch (error) {
    await showFailure("Note Not Duplicated", error);
  }
};

export const copyNote = async (note: Note): Promise<void> => {
  try {
    await Clipboard.copy(note.body);
    await showToast({ style: Toast.Style.Success, title: "Note Copied" });
  } catch (error) {
    await showFailure("Note Not Copied", error);
  }
};

/** Opens the note's Markdown file in the app that opens Markdown files. */
export const openNoteExternally = async (note: Note): Promise<void> => {
  const openSettings = { title: "Open Extension Settings", onAction: () => openExtensionPreferences() };
  const folder = autoSaveFolder();
  if (!folder) {
    await showToast({
      style: Toast.Style.Failure,
      title: "No Auto Save Location Set",
      message: "Set a folder in the extension settings",
      primaryAction: openSettings,
    });
    return;
  }
  if (!isFolderAvailable(folder)) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Auto Save Location Not Found",
      message: "The folder no longer exists — update it in the extension settings",
      primaryAction: openSettings,
    });
    return;
  }
  // The file is brought up to date first, so that what is opened is what Raycast shows
  await catchUp().catch(() => undefined);
  const notePath = findNoteFile(dataPaths(), folder, note);
  if (!notePath) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Note File Not Found",
      message: "Save the note or run Sync with Folder to export it first",
    });
    return;
  }
  try {
    await open(notePath);
  } catch {
    await showToast({ style: Toast.Style.Failure, title: "Failed to Open Note", message: notePath });
  }
};

// How often the summary is saved while the answer is still coming in, in milliseconds
const SUMMARY_SAVE_INTERVAL = 500;

/** Asks Raycast AI for a summary and shows it at the top of the note while it is written. */
export const summarizeNote = async (note: Note): Promise<void> => {
  if (note.body.trim() === "") {
    // Without a text the AI would be asked nothing, and answer with something made up
    await showToast({
      style: Toast.Style.Failure,
      title: "Nothing to Summarize",
      message: "Write something in the note first",
    });
    return;
  }
  const toast = await showToast({
    title: "Generating AI summary…",
    message: "Please wait",
    style: Toast.Style.Animated,
  });

  try {
    let summary = "";
    let lastSaved = 0;
    const save = () => {
      lastSaved = Date.now();
      change((draft) => setSummary(draft, note.id, summary));
    };

    const answer = AI.ask(
      `Summarize the note here: ${note.body}. Be concise and informative. Avoid any conversational tone and DO NOT include the original text in the summary. The output will be displayed at the top of the note. Do NOT put any headings or titles in the summary, including something like "summary:".`,
    );
    answer.on("data", (chunk) => {
      summary += chunk;
      if (Date.now() - lastSaved >= SUMMARY_SAVE_INTERVAL) {
        try {
          save();
        } catch {
          // The save at the end reports it
        }
      }
    });

    const complete = await answer;
    if (typeof complete === "string" && complete !== "") {
      summary = complete;
    }
    save();

    toast.title = "AI summary generated";
    toast.message = "";
    toast.style = Toast.Style.Success;
  } catch {
    toast.title = "Failed to generate AI summary";
    toast.message = "Please try again";
    toast.style = Toast.Style.Failure;
  }
};

export const clearNoteSummary = async (note: Note): Promise<void> => {
  try {
    change((draft) => setSummary(draft, note.id));
  } catch (error) {
    await showFailure("Summary Not Cleared", error);
  }
};
