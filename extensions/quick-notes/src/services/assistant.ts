// What Raycast AI does with the notes. The tools in src/tools and the reader of mentioned
// notes are thin wrappers around these. Each one looks at what is on disk at that moment.
import { Action } from "@raycast/api";
import type { Tool } from "@raycast/api";
import * as assistant from "../lib/assistant";
import type {
  AppendInput,
  CreateInput,
  MentionItem,
  NoteDetails,
  NoteInfo,
  SearchInput,
  SearchResult,
  TagList,
  UpdateInput,
  Updated,
  WriteContext,
  Written,
} from "../lib/assistant";
import type { Collection } from "../lib/edits";
import { newNoteId } from "../lib/ids";
import { StoreUnreadableError } from "../storage/store";
import { getRandomColor } from "../utils/utils";
import { autoSaveFolder } from "./config";
import { change, refreshStore, settle } from "./store";

// How much of a note's text the question before deleting it shows: enough to recognize the note
const DELETE_EXCERPT_LENGTH = 200;

/** What a tool shows the user before it runs. Undefined lets it run without asking. */
export type Confirmation = Awaited<ReturnType<Tool.Confirmation<never>>>;

const current = (): Collection => {
  const store = refreshStore();
  if (store.status === "unreadable") {
    throw new StoreUnreadableError(store.reason ?? "it is damaged");
  }
  return store;
};

const context = (): WriteContext => ({
  now: new Date(),
  newId: newNoteId,
  tagColor: () => getRandomColor().name,
});

// Saves the change and waits for the Markdown files, since nothing is left running once a
// tool has answered. What went wrong in the folder is added to what the AI is told; the
// change itself is saved either way.
const save = async <T extends { remark?: string }>(fn: (draft: Collection) => T): Promise<T> => {
  const { result, folder } = change(fn);
  const problem = await folder;
  await settle();
  return problem ? { ...result, remark: [result.remark, problem].filter(Boolean).join(" ") } : result;
};

export const searchNotes = async (input: SearchInput): Promise<SearchResult> => assistant.searchNotes(current(), input);

export const getNote = async (id: string): Promise<NoteDetails> => assistant.readNote(current(), id);

export const listTags = async (): Promise<TagList> => assistant.listTags(current());

export const createNote = (input: CreateInput): Promise<Written> =>
  save((draft) => assistant.createNote(draft, input, context()));

export const appendToNote = (input: AppendInput): Promise<Written> =>
  save((draft) => assistant.appendToNote(draft, input, context()));

export const updateNote = (input: UpdateInput): Promise<Updated> =>
  save((draft) => assistant.updateNote(draft, input, context()));

export interface Deleted {
  /** The note that was deleted. */
  deleted: NoteInfo;
  /** Set when the note's Markdown file could not be moved to the Trash. */
  remark?: string;
}

export const deleteNote = (id: string): Promise<Deleted> =>
  save((draft): Deleted => ({ deleted: assistant.removeNote(draft, id) }));

// A confirmation names the note that is really meant, whatever the AI called it. When the
// request cannot be carried out there is nothing to confirm: the tool says what is wrong.
// When the note could not be looked at for any other reason, the question is still asked,
// about what the AI passed: the tool may find the note a moment later, and must not act unasked.
const confirming = async (describe: () => Confirmation, unseen: () => Confirmation): Promise<Confirmation> => {
  try {
    return describe();
  } catch (error) {
    return error instanceof assistant.ToolError ? undefined : unseen();
  }
};

// What the AI passed, for a question about a note that could not be looked at
const passed = (value: unknown): string | undefined => {
  const text = typeof value === "string" ? value.trim() : "";
  return text === "" ? undefined : assistant.clipForConfirmation(text);
};

const ADD_TEXT = "Add this text to the end of the note?";
const REPLACE_TEXT = "Replace the text of this note? What it says now is overwritten.";
const RENAME = "Rename this note?";
const DELETE = "Delete this note?";

export const confirmAppend = (input: AppendInput): Promise<Confirmation> =>
  confirming(
    () => {
      const { note, text } = assistant.planAppend(current(), input);
      return {
        message: ADD_TEXT,
        info: [
          { name: "Note", value: note.title },
          { name: "Text to Add", value: assistant.clipForConfirmation(text) },
        ],
      };
    },
    () => ({
      message: ADD_TEXT,
      info: [
        { name: "Note", value: passed(input?.id) },
        { name: "Text to Add", value: passed(input?.text) },
      ],
    }),
  );

export const confirmUpdate = (input: UpdateInput): Promise<Confirmation> =>
  confirming(
    () => {
      const plan = assistant.planUpdate(current(), input);
      if (assistant.onlyTags(plan)) {
        // Tags are added and taken off one by one, so nothing can get lost by it
        return undefined;
      }
      // A title or text that was passed is asked about even when the note says the same right
      // now: it is what gets written if the note says something else by the time the answer is in
      const text = plan.body ?? plan.givenBody;
      return {
        style: text === undefined ? Action.Style.Regular : Action.Style.Destructive,
        message: text === undefined ? RENAME : REPLACE_TEXT,
        info: [
          { name: "Note", value: plan.note.title },
          { name: "New Title", value: plan.title ?? plan.givenTitle },
          { name: "New Text", value: text === undefined ? undefined : assistant.clipForConfirmation(text) },
          { name: "Tags Added", value: plan.addTags.join(", ") || undefined },
          { name: "Tags Removed", value: plan.removeTags.join(", ") || undefined },
        ],
      };
    },
    () => {
      const title = passed(input?.title);
      const text = passed(input?.body);
      if (title === undefined && text === undefined) {
        return undefined;
      }
      return {
        style: text === undefined ? Action.Style.Regular : Action.Style.Destructive,
        message: text === undefined ? RENAME : REPLACE_TEXT,
        info: [
          { name: "Note", value: passed(input?.id) },
          { name: "New Title", value: title },
          { name: "New Text", value: text },
        ],
      };
    },
  );

export const confirmDelete = (id: string): Promise<Confirmation> =>
  confirming(
    () => {
      const note = assistant.findNote(current(), id);
      const text = note.body.replace(/\s+/g, " ").trim();
      return {
        style: Action.Style.Destructive,
        message: DELETE,
        info: [
          { name: "Note", value: note.title },
          { name: "Tags", value: note.tags.join(", ") || undefined },
          { name: "Text", value: text === "" ? undefined : assistant.clipForConfirmation(text, DELETE_EXCERPT_LENGTH) },
          { name: "Markdown File", value: autoSaveFolder() ? "Moved to the Trash" : undefined },
        ],
      };
    },
    () => ({ style: Action.Style.Destructive, message: DELETE, info: [{ name: "Note", value: passed(id) }] }),
  );

export const searchMentions = async (query: string): Promise<MentionItem[]> => assistant.mentionItems(current(), query);

export const readMentionedNote = async (uri: string): Promise<string> => assistant.readMention(current(), uri);
