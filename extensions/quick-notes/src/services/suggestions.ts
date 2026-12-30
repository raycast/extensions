// The AI suggestions in View Notes: tags and a title for a note. Raycast AI only proposes;
// what is applied is the user's choice.
import { AI, Color, confirmAlert, Icon, showToast, Toast } from "@raycast/api";
import { renameNote, toggleTagWithList } from "../lib/edits";
import { nothingToGoBy, parseTagSuggestions, parseTitleSuggestion, tagPrompt, titlePrompt } from "../lib/suggestions";
import type { Note } from "../lib/types";
import { getRandomColor } from "../utils/utils";
import { showFailure } from "./feedback";
import { change, getStore, refreshStore } from "./store";

const NOTHING_TO_GO_BY = "Write something in the note first";

const GONE = { title: "Note Not Found", message: "It was deleted meanwhile" };

/** Asks Raycast AI which tags fit the note with this id. Gives the ones the note does not have yet. */
export const suggestTags = async (noteId: string): Promise<string[]> => {
  const store = refreshStore();
  const stored = store.notes.find((note) => note.id === noteId);
  if (!stored) {
    throw new Error("The note was deleted meanwhile");
  }
  if (nothingToGoBy(stored)) {
    throw new Error(NOTHING_TO_GO_BY);
  }
  const known = store.tags.map((tag) => tag.name);
  const answer = await AI.ask(tagPrompt(stored, known), { creativity: "low" });
  return parseTagSuggestions(answer, { known, onNote: stored.tags });
};

/** Puts a suggested tag on the note, or takes it off again. A tag that is new joins the tag list. */
export const toggleSuggestedTag = async (note: Note, tag: string): Promise<void> => {
  try {
    const { folder } = change((draft) => toggleTagWithList(draft, note.id, tag, () => getRandomColor().name));
    const problem = await folder;
    if (problem) {
      await showToast({ style: Toast.Style.Success, title: "Note Saved", message: problem });
    }
  } catch (error) {
    await showFailure("Tag Not Saved", error);
  }
};

/** Asks Raycast AI for a title and renames the note to it if the user agrees. */
export const suggestTitle = async (note: Note): Promise<void> => {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Asking AI for a Title…" });
  const fail = (title: string, message?: string) => {
    toast.style = Toast.Style.Failure;
    toast.title = title;
    toast.message = message;
  };

  let stored: Note | undefined;
  let title: string;
  try {
    // The note as it is stored right now, which can be newer than the one the list showed
    stored = refreshStore().notes.find((candidate) => candidate.id === note.id);
    if (!stored) {
      fail(GONE.title, GONE.message);
      return;
    }
    if (nothingToGoBy(stored)) {
      fail("Nothing to Go By", NOTHING_TO_GO_BY);
      return;
    }
    title = parseTitleSuggestion(await AI.ask(titlePrompt(stored), { creativity: "low" }));
  } catch (error) {
    console.error("Quick Notes could not get a title suggestion:", error);
    fail("Failed to Suggest a Title", "Please try again");
    return;
  }
  if (title === "" || title === stored.title) {
    fail("No New Title Suggested", title === "" ? undefined : "The AI would keep the title as it is");
    return;
  }
  const takenBy = `Another note is called "${title}"`;
  if (getStore().notes.some((other) => other.id !== note.id && other.title === title)) {
    fail("Title Already Used", takenBy);
    return;
  }
  await toast.hide();

  const confirmed = await confirmAlert({
    icon: { source: Icon.Pencil, tintColor: Color.Blue },
    title: "Rename this note?",
    message: `"${stored.title}" would become "${title}".`,
    primaryAction: { title: "Rename" },
  });
  if (!confirmed) {
    return;
  }
  try {
    const { result, folder } = change((draft) => renameNote(draft, note.id, title, new Date()));
    if (result === "taken") {
      // Another note took the title while the question was open
      await showToast({ style: Toast.Style.Failure, title: "Title Already Used", message: takenBy });
    } else if (result === "gone") {
      await showToast({ style: Toast.Style.Failure, ...GONE });
    } else {
      await showToast({ style: Toast.Style.Success, title: "Note Renamed", message: (await folder) ?? title });
    }
  } catch (error) {
    await showFailure("Note Not Renamed", error);
  }
};
