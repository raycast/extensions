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
import { showFailureToast, useAI } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { occasionById, occasions, templatesFor } from "../data/templates.schema";
import { FormSendActions } from "../lib/actions";
import { cleanAIOutput, rewritePrompt } from "../lib/ai";
import {
  applyRewrite,
  canRestore,
  changeAnswer,
  changeName,
  changeNote,
  fieldId,
  isExample,
  noteText,
  notReady,
  phrasingHint,
  restorePrevious,
  startNote,
  withTemplate,
  writtenHint,
  type KindNoteDraft,
} from "../lib/note";
import { pickFresh, remember } from "../lib/pick";
import { useSaved } from "../lib/saved";
import { MOD, MOD_SHIFT, SHORTCUT } from "../lib/shortcuts";
import { getRecent, markRecent } from "../lib/storage";
import { cleanName } from "../lib/text";
import { isOccasionId, type OccasionId, type Template } from "../types";

interface KindNoteFormProps {
  name?: string;
  occasion?: OccasionId;
  draft?: KindNoteDraft;
  /** Turned on for the root command only; pushed forms can't keep drafts. */
  enableDrafts?: boolean;
  /** Goes back to the view underneath after sending, for when that view holds unsaved work. */
  returnAfterSend?: boolean;
}

export function KindNoteForm({ name, occasion, draft, enableDrafts, returnAfterSend }: KindNoteFormProps) {
  const [opening] = useState(() =>
    startNote({ name, occasion, draft, pick: (templates) => pickFresh(templates) ?? templates[0] }),
  );
  const [state, setState] = useState(opening);
  /** Templates to avoid, most recent first: what was sent before, plus what this form already showed. */
  const [recent, setRecent] = useState<string[]>([]);
  const [rewriteNote, setRewriteNote] = useState<string>();
  const latest = useRef(state);
  latest.current = state;
  const saved = useSaved();

  const slots = occasionById(state.occasion).slots;
  const note = noteText(state);
  const blockedReason = notReady(state);
  const wordingHint = phrasingHint(state);
  const aiEnabled = getPreferenceValues<Preferences>().useAI && environment.canAccess(AI);

  useEffect(() => {
    getRecent("templates").then((history) => {
      setRecent((shown) => shown.reduceRight((list, id) => remember(list, id), history));
      // The first pick was made without history. Improve on it only while the form is untouched.
      if (draft || !history.includes(opening.template.id)) return;
      setState((current) => (current === opening ? withTemplate(opening, choose(opening.occasion, history)) : current));
    });
  }, []);

  function choose(occasionId: OccasionId, avoid: string[], current?: string): Template {
    const templates = templatesFor(occasionId);
    return pickFresh(templates, avoid, current) ?? templates[0];
  }

  function shuffleWording() {
    const { id } = state.template;
    const shown = remember(recent, id);
    setRecent(shown);
    setState(withTemplate(state, choose(state.occasion, shown, id)));
  }

  async function saveNote() {
    if (blockedReason) {
      await showToast({ style: Toast.Style.Failure, title: "Not ready to save", message: blockedReason });
      return;
    }
    await saved.save({ kind: "note", text: note.trim(), to: cleanName(state.name) || undefined });
  }

  async function rewriteWithAI() {
    if (blockedReason) {
      await showToast({ style: Toast.Style.Failure, title: "Not ready to rewrite", message: blockedReason });
      return;
    }
    if (!aiEnabled || rewriteNote !== undefined) return;
    setRewriteNote(note);
  }

  async function finishRewrite(original: string, answer: string) {
    const text = cleanAIOutput(answer);
    if (!text) {
      await showFailureToast(new Error("Raycast AI returned an empty note."), { title: "Couldn't rewrite" });
      return;
    }
    if (noteText(latest.current) !== original) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Kept your changes",
        message: "The note changed while AI was rewriting it. Try again if you still want a rewrite.",
      });
      return;
    }
    if (text === original.trim()) {
      await showToast({
        style: Toast.Style.Success,
        title: "Nothing to change",
        message: "Raycast AI kept your wording.",
      });
      return;
    }
    setState((current) => (noteText(current) === original ? applyRewrite(current, text) : current));
    await showToast({
      style: Toast.Style.Success,
      title: "Rewritten",
      message: "The action panel can bring your wording back",
    });
  }

  return (
    <Form
      isLoading={rewriteNote !== undefined}
      enableDrafts={enableDrafts}
      navigationTitle={enableDrafts ? undefined : occasionById(state.occasion).title}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <FormSendActions
              text={note.trim()}
              onSent={() => markRecent("templates", state.template.id)}
              blockedReason={blockedReason}
              returnAfterSend={returnAfterSend}
            />
            <Action
              title="Save Note"
              icon={Icon.Bookmark}
              shortcut={Keyboard.Shortcut.Common.Save}
              onAction={saveNote}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Try Different Wording"
              icon={Icon.Shuffle}
              shortcut={SHORTCUT.next}
              onAction={shuffleWording}
            />
            {state.written && (
              <Action
                title="Rebuild Note from Fields"
                icon={Icon.ArrowCounterClockwise}
                shortcut={SHORTCUT.rebuild}
                onAction={() => setState(withTemplate(state, state.template))}
              />
            )}
            {aiEnabled && rewriteNote === undefined && (
              <Action title="Rewrite with AI" icon={Icon.Wand} shortcut={SHORTCUT.rewrite} onAction={rewriteWithAI} />
            )}
            {canRestore(state) && (
              <Action
                title="Restore Previous Wording"
                icon={Icon.Undo}
                shortcut={SHORTCUT.restore}
                onAction={() => setState(restorePrevious)}
              />
            )}
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      {rewriteNote !== undefined && (
        <NoteRewrite
          note={rewriteNote}
          onFinish={() => setRewriteNote(undefined)}
          onAnswer={(answer) => finishRewrite(rewriteNote, answer)}
        />
      )}
      <Form.Dropdown
        id="occasion"
        title="Occasion"
        info={occasionById(state.occasion).hint}
        value={state.occasion}
        onChange={(next) => {
          if (isOccasionId(next) && next !== state.occasion) setState(withTemplate(state, choose(next, recent)));
        }}
      >
        {occasions.map((o) => (
          <Form.Dropdown.Item key={o.id} value={o.id} title={o.title} />
        ))}
      </Form.Dropdown>
      <Form.Description text={`Fill in what happened. ${MOD}R tries different wording and keeps your answers.`} />
      <Form.TextField
        id="name"
        title="To"
        placeholder="Their name (optional)"
        value={state.name}
        onChange={(next) => setState((current) => changeName(current, next))}
      />
      {slots.map((slot) => {
        const id = fieldId(state.occasion, slot.key);
        const value = state.answers[id] ?? "";
        return (
          <Form.TextField
            key={id}
            id={id}
            title={slot.label}
            placeholder={slot.placeholder}
            info={slot.optional ? "Optional. Leave it empty and the note still reads cleanly." : undefined}
            value={value}
            onChange={(next) => setState((current) => changeAnswer(current, id, next))}
          />
        );
      })}
      <Form.Separator />
      <Form.TextArea
        id="note"
        title="Note"
        placeholder={note}
        value={isExample(state) ? "" : note}
        onChange={(next) => setState((current) => changeNote(current, next))}
        info="Updates as you fill in the fields, until you edit it yourself."
      />
      {state.written && (
        <Form.Description text={`${writtenHint(state)} ${MOD_SHIFT}R builds it from the fields again.`} />
      )}
      {wordingHint && <Form.Description text={wordingHint} />}
    </Form>
  );
}

function NoteRewrite({
  note,
  onFinish,
  onAnswer,
}: {
  note: string;
  onFinish: () => void;
  onAnswer: (answer: string) => Promise<void>;
}) {
  const { isLoading, data, error } = useAI(rewritePrompt(note), {
    creativity: "low",
    stream: false,
    failureToastOptions: {
      title: "Couldn't rewrite",
      primaryAction: { title: "Dismiss", onAction: (toast) => toast.hide() },
    },
  });
  const finished = useRef(false);

  useEffect(() => {
    if (isLoading || finished.current) return;
    finished.current = true;
    if (error) {
      onFinish();
    } else {
      void onAnswer(data)
        .catch((error) => console.error("Failed to finish rewrite", error))
        .finally(onFinish);
    }
  }, [isLoading, data, error, onAnswer, onFinish]);

  return null;
}
