import { occasionById, templatesFor } from "../data/templates.schema";
import { isOccasionId, type OccasionId, type Slot, type Template } from "../types";
import { cleanValue, hasBlanks, renderTemplate } from "./template";
import { addressTo, cleanName, greets, mentions, regreet } from "./text";

/** Form values Raycast restores from an unfinished draft, keyed by field id. */
export interface KindNoteDraft {
  occasion?: string;
  name?: string;
  note?: string;
  [field: string]: string | undefined;
}

type Answers = Record<string, string>;

/** How the note is worded, apart from who it's for. */
interface Wording {
  occasion: OccasionId;
  template: Template;
  answers: Answers;
  /**
   * Set once the sender or Raycast AI changes the note itself, which then stops following the fields.
   * `name` is who the text greets, so the greeting can still move when To changes.
   */
  written?: { text: string; name: string; byAI?: boolean };
}

/** Everything in the form. The note is worked out from this with `noteText`, so it can't disagree with the fields. */
export interface NoteState extends Wording {
  name: string;
  /** The wording that Restore Previous Wording swaps back in. */
  previous?: Wording;
}

/** Answers are kept per occasion, because `did` is what they did in a thank-you and what you did in an apology. */
export function fieldId(occasion: OccasionId, key: string): string {
  return `${occasion}_${key}`;
}

/** Drops words the template already says: "thanks for covering" in Thanks For → "covering". */
function withoutRepeat({ repeats = [] }: Slot, value: string): string {
  const phrases = repeats.map((words) => words.replaceAll("'", "['’]").replaceAll(" ", ",?\\s+"));
  return phrases.length ? value.replace(new RegExp(`^\\s*(${phrases.join("|")}),?\\s+`, "i"), "") : value;
}

function valuesFor(occasion: OccasionId, answers: Answers): Answers {
  return Object.fromEntries(
    occasionById(occasion).slots.map((s) => [s.key, withoutRepeat(s, answers[fieldId(occasion, s.key)] ?? "")]),
  );
}

function answersFrom(draft: KindNoteDraft | undefined): Answers {
  const out: Answers = {};
  for (const [id, value] of Object.entries(draft ?? {})) {
    if (isOccasionId(id.split("_")[0]) && typeof value === "string") out[id] = value;
  }
  return out;
}

function fromFields({ occasion, template, answers }: Wording, name: string): string {
  return addressTo(name, renderTemplate(template.text, valuesFor(occasion, answers)));
}

export function noteText(state: NoteState): string {
  return state.written ? regreet(state.written.text, state.written.name, state.name) : fromFields(state, state.name);
}

/**
 * With no answers yet the note is only an example, "Many thanks for ___.", which the form shows as a placeholder.
 * As a value, Raycast would keep it as a draft each time someone opens the form and leaves.
 */
export function isExample(state: NoteState): boolean {
  return !state.written && !Object.values(valuesFor(state.occasion, state.answers)).some(cleanValue);
}

export function startNote({
  name = "",
  occasion = "thanks",
  draft,
  pick,
}: {
  name?: string;
  occasion?: OccasionId;
  draft?: KindNoteDraft;
  pick: (templates: Template[]) => Template;
}): NoteState {
  const base = {
    occasion: isOccasionId(draft?.occasion) ? draft.occasion : occasion,
    name: draft?.name ?? name,
    answers: answersFrom(draft),
  };
  const templates = templatesFor(base.occasion);
  const text = draft?.note;
  const fresh = { ...base, template: pick(templates) };
  if (typeof text !== "string" || (!text && isExample(fresh))) return fresh;
  const source = templates.find((template) => fromFields({ ...base, template }, base.name) === text);
  if (source) return { ...base, template: source };
  return { ...fresh, written: { text, name: base.name } };
}

/** When the sender greeted them in the note before To said so, the greeting follows To from here on. */
function adoptGreeting(state: NoteState): NoteState {
  const { written, name } = state;
  return written && greets(written.text, name) ? { ...state, written: { ...written, name } } : state;
}

export function changeName(state: NoteState, name: string): NoteState {
  if (name === state.name) return state;
  const next = { ...state, name };
  if (!next.written) return next;
  if (noteText(next) === fromFields(next, name)) return { ...next, written: undefined };
  return adoptGreeting(next);
}

export function changeAnswer(state: NoteState, id: string, value: string): NoteState {
  return value === (state.answers[id] ?? "") ? state : { ...state, answers: { ...state.answers, [id]: value } };
}

export function changeNote(state: NoteState, text: string): NoteState {
  if (isExample({ ...state, written: undefined })) {
    if (!text) return state.written ? { ...state, written: undefined } : state;
    return { ...state, written: { text, name: state.name } };
  }
  if (text === noteText(state)) return state;
  if (text === fromFields(state, state.name)) return { ...state, written: undefined };
  return { ...state, written: { text, name: state.name } };
}

function wordingOf({ occasion, template, answers, written }: NoteState): Wording {
  const ids = occasionById(occasion).slots.map((s) => fieldId(occasion, s.key));
  return { occasion, template, written, answers: Object.fromEntries(ids.map((id) => [id, answers[id] ?? ""])) };
}

const isHandWritten = (wording: Wording | undefined) => wording?.written !== undefined && !wording.written.byAI;

/** Follows the fields again, in this template. */
export function withTemplate(state: NoteState, template: Template): NoteState {
  return {
    ...state,
    occasion: template.occasion,
    template,
    written: undefined,
    previous: isHandWritten(state) ? wordingOf(state) : state.previous,
  };
}

export function applyRewrite(state: NoteState, text: string): NoteState {
  return {
    ...state,
    written: { text, name: state.name, byAI: true },
    // Wording the sender wrote outranks wording that can be rebuilt from the fields or asked for again.
    previous: isHandWritten(state) || !isHandWritten(state.previous) ? wordingOf(state) : state.previous,
  };
}

/** Swaps the previous wording and its answers back in. The current ones take its place, so nothing is lost. */
export function restorePrevious(state: NoteState): NoteState {
  if (!state.previous) return state;
  return adoptGreeting({
    ...state,
    ...state.previous,
    answers: { ...state.answers, ...state.previous.answers },
    previous: wordingOf(state),
  });
}

export function canRestore(state: NoteState): boolean {
  return state.previous !== undefined && noteText(restorePrevious(state)) !== noteText(state);
}

/** Why the note can't be sent yet, or undefined when it can. */
export function notReady(state: NoteState): string | undefined {
  const values = valuesFor(state.occasion, state.answers);
  const missing = occasionById(state.occasion).slots.filter((s) => !s.optional && !cleanValue(values[s.key]));
  if (!state.written && missing.length > 0) return `Fill in ${missing.map((s) => `“${s.label}”`).join(" and ")} first.`;
  const note = noteText(state);
  if (hasBlanks(note)) return "Replace the ___ in your note first.";
  if (!note.trim()) return "Your note is empty.";
}

/** Required slots finish a sentence like "Thanks for …", so an answer that starts one of its own won't fit. */
export function phrasingHint(state: NoteState): string | undefined {
  if (state.written) return undefined;
  const startsSentence = /^\s*(i|you|we|he|she|they)('\w+\s|\s+(?!and\b|\w+ing\b))/i;
  const slot = occasionById(state.occasion).slots.find((s) => {
    const answer = withoutRepeat(s, state.answers[fieldId(state.occasion, s.key)] ?? "");
    return !s.optional && startsSentence.test(answer.replaceAll("’", "'"));
  });
  return slot && `“${slot.label}” reads best worded like “${slot.placeholder}”.`;
}

/** Shown while the note no longer follows the fields. */
export function writtenHint(state: NoteState): string | undefined {
  if (!state.written) return undefined;
  const who = cleanName(state.name);
  const unnamed = who && !mentions(noteText(state), who) ? ` It doesn't mention ${who}.` : "";
  return `You've changed this note, so the fields above no longer update it.${unnamed}`;
}
