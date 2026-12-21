import {
  Action,
  ActionPanel,
  AI,
  environment,
  Form,
  getPreferenceValues,
  Icon,
  Keyboard,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { occasionById, occasions, templatesFor } from "../data/templates.schema";
import { FormSendActions, MOD } from "../lib/actions";
import { cleanAIOutput, rewritePrompt } from "../lib/ai";
import { pickFresh, remember } from "../lib/pick";
import { SAVE_SHORTCUT, useSaved } from "../lib/saved";
import { getRecent, markRecent } from "../lib/storage";
import { hasBlanks, renderTemplate } from "../lib/template";
import { addressTo, cleanName, owedAfterRewrite, owedGreeting, readdress, type OwedGreeting } from "../lib/text";
import { answersFrom, fieldId, templateForDraft, valuesFor, type KindNoteDraft } from "../lib/note";
import { isOccasionId, type OccasionId, type Template } from "../types";

export type { KindNoteDraft } from "../lib/note";

interface KindNoteFormProps {
  name?: string;
  occasion?: OccasionId;
  /** Values Raycast restored from an unfinished draft. */
  draft?: KindNoteDraft;
  /** Turned on for the root command only; pushed forms can't keep drafts. */
  enableDrafts?: boolean;
}

export function KindNoteForm({ name: initialName, occasion: initialOccasion, draft, enableDrafts }: KindNoteFormProps) {
  const startOccasion: OccasionId = isOccasionId(draft?.occasion) ? draft.occasion : (initialOccasion ?? "thanks");
  const [occasionId, setOccasionId] = useState<OccasionId>(startOccasion);
  const [name, setName] = useState(draft?.name ?? initialName ?? "");
  const [answers, setAnswers] = useState<Record<string, string>>(() => answersFrom(draft));
  const [restored] = useState(() => templateForDraft(draft, startOccasion, answersFrom(draft)));
  const [template, setTemplate] = useState<Template | undefined>(
    () => restored ?? pickFresh(templatesFor(startOccasion)),
  );
  /** Wording to avoid, most recent first: what was sent before, plus what was already shown in this form. */
  const [recentTemplates, setRecentTemplates] = useState<string[]>([]);
  /** Set once the sender asks for other wording, so history loading late doesn't swap what they chose. */
  const choseWording = useRef(false);
  /** Set once the sender types in the note itself; from then on the note stops following the fields. */
  const [editedNote, setEditedNote] = useState<string | undefined>(() =>
    draft?.note && !restored ? draft.note : undefined,
  );
  /**
   * What the note was before a rewrite, a shuffle or a rebuild replaced it, so Restore My Wording can bring it back.
   * `note` is undefined when the note was following the fields, and restoring sets it following them again.
   * `name` and `owed` say who it was addressed to, so it comes back addressed to whoever the note is for now.
   */
  const [previous, setPrevious] = useState<{ note: string | undefined; name: string; owed?: OwedGreeting }>();
  /** Set while an edited note has lost its greeting, or never had one, because To is empty. */
  const owed = useRef<OwedGreeting | undefined>(undefined);
  /** True while the note is the AI's text, which never counts as the sender's own wording. */
  const isAIText = useRef(false);
  const [isRewriting, setIsRewriting] = useState(false);
  const saved = useSaved();

  const occasion = occasionById(occasionId);
  const values = useMemo(() => valuesFor(occasionId, answers), [occasionId, answers]);
  const aiEnabled = getPreferenceValues<Preferences>().useAI && environment.canAccess(AI);

  useEffect(() => {
    getRecent("templates").then((recent) => {
      setRecentTemplates((shown) => shown.reduceRight((list, id) => remember(list, id), recent));
      // The first pick happened before history loaded. Re-pick only if it landed on recent wording and is still
      // the first pick, so the note doesn't change under the sender for no reason.
      const templates = templatesFor(startOccasion);
      const hasUnused = templates.some((t) => !recent.includes(t.id));
      if (!draft?.note && !restored && !choseWording.current && hasUnused) {
        setTemplate((current) =>
          current && current.occasion === startOccasion && recent.includes(current.id)
            ? pickFresh(templates, recent, current.id)
            : current,
        );
      }
    });
  }, []);

  const generated = useMemo(
    () => (template ? addressTo(name, renderTemplate(template.text, values)) : ""),
    [template, name, values],
  );
  const note = editedNote ?? generated;
  const restorable =
    previous?.note === undefined ? { note: generated } : readdress(previous.note, previous.name, name, previous.owed);
  /** The note as of the latest render, so a slow AI reply can tell whether the sender changed anything meanwhile. */
  const latestNote = useRef(note);
  latestNote.current = note;

  const missing = occasion.slots.filter((s) => !s.optional && !(values[s.key] ?? "").trim());
  const blockedReason =
    editedNote === undefined && missing.length > 0
      ? `Fill in ${missing.map((s) => s.label).join(" and ")} first.`
      : hasBlanks(note)
        ? "Replace the ___ in your note first."
        : note.trim().length === 0
          ? "Your note is empty."
          : undefined;

  /** Lets the note follow the fields again, keeping a hand-edited note so Restore My Wording can bring it back. */
  function followFields() {
    if (editedNote !== undefined && !isAIText.current) setPrevious({ note: editedNote, name, owed: owed.current });
    owed.current = undefined;
    isAIText.current = false;
    setEditedNote(undefined);
  }

  function changeOccasion(next: string) {
    if (!isOccasionId(next) || next === occasionId) return;
    choseWording.current = true;
    setOccasionId(next);
    setTemplate(pickFresh(templatesFor(next), recentTemplates));
    followFields();
  }

  function shuffleWording() {
    choseWording.current = true;
    const shown = template ? remember(recentTemplates, template.id) : recentTemplates;
    setRecentTemplates(shown);
    setTemplate(pickFresh(templatesFor(occasionId), shown, template?.id));
    followFields();
  }

  function changeName(next: string) {
    if (editedNote !== undefined) {
      const moved = readdress(editedNote, name, next, owed.current);
      owed.current = moved.owed;
      setEditedNote(moved.note);
    }
    setName(next);
  }

  function changeNote(next: string) {
    if (editedNote === undefined && !cleanName(name)) owed.current = owedGreeting(generated);
    if (next !== note) isAIText.current = false;
    setEditedNote(next === generated ? undefined : next);
  }

  function restoreWording() {
    if (!previous) return;
    owed.current = restorable.owed;
    isAIText.current = false;
    setEditedNote(previous.note === undefined ? undefined : restorable.note);
    setPrevious(undefined);
  }

  async function onSent() {
    if (template) setRecentTemplates(await markRecent("templates", template.id));
  }

  async function saveNote() {
    if (blockedReason) {
      await showToast({ style: Toast.Style.Failure, title: "Not ready to save", message: blockedReason });
      return;
    }
    await saved.save({ kind: "note", text: note.trim(), to: name.trim() || undefined });
  }

  async function rewriteWithAI() {
    if (blockedReason) {
      await showToast({ style: Toast.Style.Failure, title: "Not ready to rewrite", message: blockedReason });
      return;
    }
    if (isRewriting) return;
    const original = note;
    setIsRewriting(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Rewriting…" });
    try {
      const result = cleanAIOutput(await AI.ask(rewritePrompt(original), { creativity: "low" }));
      if (!result) throw new Error("Raycast AI returned an empty note.");
      if (latestNote.current !== original) {
        toast.style = Toast.Style.Failure;
        toast.title = "Kept your changes";
        toast.message = "The note changed while AI was rewriting it. Try again if you still want a rewrite.";
        return;
      }
      if (result === original.trim()) {
        toast.style = Toast.Style.Success;
        toast.title = "Nothing to change";
        toast.message = "Raycast AI kept your wording.";
        return;
      }
      if (!isAIText.current) setPrevious({ note: editedNote, name, owed: owed.current });
      const due = editedNote === undefined && !cleanName(name) ? owedGreeting(generated) : owed.current;
      owed.current = owedAfterRewrite(due, original, result);
      isAIText.current = true;
      setEditedNote(result);
      toast.style = Toast.Style.Success;
      toast.title = "Rewritten";
      toast.message = "Restore My Wording in the action panel undoes it";
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't rewrite";
      toast.message = error instanceof Error ? error.message : String(error);
    } finally {
      setIsRewriting(false);
    }
  }

  return (
    <Form
      isLoading={isRewriting}
      enableDrafts={enableDrafts}
      navigationTitle={enableDrafts ? undefined : occasion.title}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <FormSendActions text={note.trim()} onSent={onSent} blockedReason={blockedReason} />
            <Action title="Save Note" icon={Icon.Bookmark} shortcut={SAVE_SHORTCUT} onAction={saveNote} />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Try Different Wording"
              icon={Icon.Shuffle}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={shuffleWording}
            />
            {editedNote !== undefined && (
              <Action
                title="Rebuild Note from Fields"
                icon={Icon.ArrowCounterClockwise}
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "r" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "r" },
                }}
                onAction={followFields}
              />
            )}
            {aiEnabled && (
              <Action
                title="Rewrite with AI"
                icon={Icon.Wand}
                shortcut={{ macOS: { modifiers: ["cmd"], key: "j" }, Windows: { modifiers: ["ctrl"], key: "j" } }}
                onAction={rewriteWithAI}
              />
            )}
            {previous && restorable.note !== note && (
              <Action
                title="Restore My Wording"
                icon={Icon.Undo}
                shortcut={{
                  macOS: { modifiers: ["cmd", "shift"], key: "j" },
                  Windows: { modifiers: ["ctrl", "shift"], key: "j" },
                }}
                onAction={restoreWording}
              />
            )}
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      <Form.Dropdown id="occasion" title="Occasion" info={occasion.hint} value={occasionId} onChange={changeOccasion}>
        {occasions.map((o) => (
          <Form.Dropdown.Item key={o.id} value={o.id} title={o.title} />
        ))}
      </Form.Dropdown>
      <Form.Description text={`Fill in what happened. ${MOD}R tries different wording and keeps your answers.`} />
      <Form.TextField id="name" title="To" placeholder="Their name (optional)" value={name} onChange={changeName} />
      {occasion.slots.map((slot) => {
        const id = fieldId(occasionId, slot.key);
        return (
          <Form.TextField
            key={id}
            id={id}
            title={slot.label}
            placeholder={slot.placeholder}
            info={slot.optional ? "Optional. Leave it empty and the note still reads cleanly." : undefined}
            value={answers[id] ?? ""}
            onChange={(v) => setAnswers((current) => ({ ...current, [id]: v }))}
          />
        );
      })}
      <Form.Separator />
      <Form.TextArea
        id="note"
        title="Note"
        value={note}
        onChange={changeNote}
        info="Updates as you fill in the fields. Edit it directly if you like."
      />
    </Form>
  );
}
