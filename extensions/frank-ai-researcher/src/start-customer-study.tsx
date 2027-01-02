import { Action, ActionPanel, Detail, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm, FormValidation } from "@raycast/utils";
import { useRef, useState } from "react";
import { createDraftStudy, DURATIONS, LANGUAGES, RESEARCH_TYPES, saveDraftSettings, Study } from "./lib/frank";

type Values = {
  name: string;
  goal: string;
  audience: string;
  questions: string;
  language: string;
  duration: string;
  researchType: string;
};

const FRANK_APP_URL = "https://app.hifrank.ai";
const SETTINGS_FALLBACK = "Frank AI Researcher could not save the language and interview length.";

function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type Settings = { language: string; duration: number };

type Content = {
  name: string;
  goals: string[];
  audience: string;
  questions: string[];
  researchType: string;
};

type Draft = {
  study: Study;
  content: Content;
  settings: Settings;
  completed: boolean;
};

function contentOf(values: Values): Content {
  return {
    name: values.name.trim(),
    goals: lines(values.goal),
    audience: values.audience.trim(),
    questions: lines(values.questions),
    researchType: values.researchType,
  };
}

function changedFields(a: Content, b: Content): string[] {
  const changed: string[] = [];
  if (a.name !== b.name) changed.push("study name");
  if (JSON.stringify(a.goals) !== JSON.stringify(b.goals)) changed.push("study goal");
  if (a.audience !== b.audience) changed.push("audience");
  if (JSON.stringify(a.questions) !== JSON.stringify(b.questions)) changed.push("questions");
  if (a.researchType !== b.researchType) changed.push("study type");
  return changed;
}

function sameSettings(a: Settings, b: Settings): boolean {
  return a.language === b.language && a.duration === b.duration;
}

function DraftCreated(props: {
  study: Study;
  settings: Settings;
  settingsError?: string;
  retry: () => Promise<Study>;
}) {
  const [study, setStudy] = useState(props.study);
  const [settingsError, setSettingsError] = useState(props.settingsError);
  const [isSaving, setIsSaving] = useState(false);
  const retrying = useRef(false);

  async function retrySettings() {
    if (retrying.current) return;
    retrying.current = true;
    setIsSaving(true);
    let toast: Awaited<ReturnType<typeof showToast>> | undefined;
    try {
      toast = await showToast({ style: Toast.Style.Animated, title: "Saving language and interview length" });
      setStudy(await props.retry());
      setSettingsError(undefined);
      toast.style = Toast.Style.Success;
      toast.title = "Language and interview length saved";
    } catch (error) {
      const msg = errorMessage(error) || SETTINGS_FALLBACK;
      setSettingsError(msg);
      if (toast) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not save language and interview length";
        toast.message = msg;
      } else {
        await showToast({
          style: Toast.Style.Failure,
          title: "Could not save language and interview length",
          message: msg,
        });
      }
    } finally {
      retrying.current = false;
      setIsSaving(false);
    }
  }

  const markdown = [
    "# " + study.name,
    "",
    "Your study is saved in Frank AI Researcher as a **draft**. Nobody can take it and no credits are spent until you publish it in Frank AI Researcher.",
    "",
    ...(settingsError
      ? [
          "**The draft was created, but its language and interview length could not be saved.** Use Retry Saving Language and Length to finish this same draft, or set them in Frank AI Researcher.",
          "",
          "Frank AI Researcher said: " + settingsError,
          "",
        ]
      : []),
    "Next: open Frank AI Researcher, review the questions, then publish to get the interview link you share with participants.",
  ].join("\n");

  return (
    <Detail
      navigationTitle={settingsError ? "Draft Created, Settings Not Saved" : "Draft Created"}
      isLoading={isSaving}
      markdown={markdown}
      actions={
        <ActionPanel>
          {settingsError ? (
            <Action title="Retry Saving Language and Length" icon={Icon.ArrowClockwise} onAction={retrySettings} />
          ) : null}
          <Action.OpenInBrowser title="Open Frank AI Researcher" url={FRANK_APP_URL} icon={Icon.Globe} />
          <Action.CopyToClipboard title="Copy Study ID" content={study.id} icon={Icon.Clipboard} />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const { push } = useNavigation();
  // Keep the draft after saving so an unchanged form cannot silently create another one.
  const currentDraft = useRef<Draft | undefined>(undefined);
  const busy = useRef(false);
  const [, setRevision] = useState(0);
  const [notice, setNotice] = useState<string | undefined>(undefined);

  function refresh() {
    setRevision((n) => n + 1);
  }

  async function saveSettings(draft: Draft, settings: Settings): Promise<Study> {
    if (currentDraft.current !== draft) {
      throw new Error("This draft is no longer linked to the form. Check it in Frank AI Researcher.");
    }
    if (draft.completed) {
      throw new Error("This draft was already saved. Open Frank AI Researcher to review or change it.");
    }
    draft.settings = settings;
    draft.study = await saveDraftSettings(draft.study, settings.language, settings.duration);
    draft.completed = true;
    setNotice(undefined);
    refresh();
    return draft.study;
  }

  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { language: "en", duration: "10", researchType: "discovery" },
    validation: {
      name: FormValidation.Required,
      goal: FormValidation.Required,
      audience: FormValidation.Required,
      questions: (value) => (value && lines(value).length > 0 ? undefined : "Add at least one question"),
    },
    async onSubmit(values) {
      if (busy.current) return;
      busy.current = true;
      try {
        const settings: Settings = { language: values.language, duration: Number(values.duration) };
        const content = contentOf(values);
        const existing = currentDraft.current;

        if (existing) {
          const changed = changedFields(existing.content, content);
          if (existing.completed && changed.length === 0 && !sameSettings(existing.settings, settings)) {
            changed.push("language or interview length");
          }
          if (changed.length > 0 || existing.completed) {
            const msg =
              changed.length > 0
                ? "These changes were not saved: " +
                  changed.join(", ") +
                  ". " +
                  (existing.completed
                    ? "The existing draft is already saved. Edit it in Frank AI Researcher, or choose Start a New Draft to create a separate study."
                    : "The existing draft still has its original content. Restore the original content and submit again to finish saving its language and interview length, or edit the existing draft in Frank AI Researcher. To create a separate study with these changes, choose Start a New Draft.")
                : "This draft is already saved in Frank AI Researcher. No new study was created. Choose Start a New Draft only if you want to create a separate study.";
            setNotice(msg);
            await showToast({
              style: Toast.Style.Failure,
              title: changed.length > 0 ? "Changes were not saved" : "Draft already saved",
              message: msg,
            });
            return;
          }
        }

        setNotice(undefined);
        const toast = await showToast({
          style: Toast.Style.Animated,
          title: existing ? "Saving language and interview length" : "Creating draft study in Frank AI Researcher",
        });
        try {
          let draft: Draft;
          let settingsError: string | undefined;
          if (existing) {
            draft = existing;
            try {
              await saveSettings(existing, settings);
            } catch (error) {
              settingsError = errorMessage(error) || SETTINGS_FALLBACK;
            }
          } else {
            const result = await createDraftStudy({ ...content, ...settings });
            settingsError = result.settingsSaved ? undefined : result.settingsError || SETTINGS_FALLBACK;
            draft = { study: result.study, content, settings, completed: !settingsError };
            currentDraft.current = draft;
          }
          if (settingsError) {
            toast.style = Toast.Style.Failure;
            toast.title = "Draft created, but language and length were not saved";
            toast.message = settingsError;
          } else {
            toast.style = Toast.Style.Success;
            toast.title = existing ? "Language and interview length saved" : "Draft study created";
          }
          const shown = draft;
          const shownSettings = { ...settings };
          push(
            <DraftCreated
              study={shown.study}
              settings={shownSettings}
              settingsError={settingsError}
              retry={async () => {
                if (busy.current) {
                  throw new Error("Another save is in progress. Wait for it to finish and try again.");
                }
                if (!sameSettings(shown.settings, shownSettings)) {
                  throw new Error(
                    "Newer language or interview length settings were submitted. Return to the form to retry those settings.",
                  );
                }
                busy.current = true;
                try {
                  return await saveSettings(shown, shownSettings);
                } finally {
                  busy.current = false;
                }
              }}
            />,
          );
        } catch (error) {
          toast.style = Toast.Style.Failure;
          toast.title = "Could not create the study";
          toast.message = errorMessage(error);
        }
      } finally {
        busy.current = false;
        refresh();
      }
    },
  });

  const current = currentDraft.current;
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={current && !current.completed ? "Retry Saving Language and Length" : "Create Draft Study"}
            icon={Icon.Microphone}
            onSubmit={handleSubmit}
          />
          {current ? (
            <>
              <Action.OpenInBrowser title="Open Frank AI Researcher" url={FRANK_APP_URL} icon={Icon.Globe} />
              <Action.CopyToClipboard title="Copy Study ID" content={current.study.id} icon={Icon.Clipboard} />
              <Action
                title="Start a New Draft"
                icon={Icon.Plus}
                onAction={async () => {
                  if (busy.current) return;
                  currentDraft.current = undefined;
                  const msg =
                    "This form is no longer linked to the previous draft, which remains in Frank AI Researcher. Nothing new has been created. Submit the form to create a separate study with the current values.";
                  setNotice(msg);
                  refresh();
                  await showToast({ style: Toast.Style.Success, title: "Ready to start a new draft", message: msg });
                }}
              />
            </>
          ) : null}
        </ActionPanel>
      }
    >
      <Form.Description text="A Frank AI Researcher account is required. Frank AI Researcher runs voice interviews, with optional participant video. This creates a draft; you publish it in Frank AI Researcher." />
      {current ? (
        <Form.Description
          title={current.completed ? "Saved Draft" : "Unfinished Draft"}
          text={
            current.completed
              ? "The draft " +
                JSON.stringify(current.study.name) +
                " is saved. Edit it in Frank AI Researcher, or choose Start a New Draft to create a separate study."
              : "The draft " +
                JSON.stringify(current.study.name) +
                " was created, but its language and interview length are not saved. Keep its original content and submit again to retry only those settings."
          }
        />
      ) : null}
      {notice ? <Form.Description title="Notice" text={notice} /> : null}
      <Form.TextField title="Study Name" placeholder="Why new users don't upgrade" {...itemProps.name} />
      <Form.TextArea
        title="Study Goal"
        placeholder="One goal per line, e.g. Learn what stops users from upgrading"
        {...itemProps.goal}
      />
      <Form.TextField title="Audience" placeholder="Users who signed up in the last 30 days" {...itemProps.audience} />
      <Form.TextArea
        title="Questions"
        placeholder="One question per line. Frank asks these and follows up on the answers."
        {...itemProps.questions}
      />
      <Form.Dropdown title="Language" {...itemProps.language}>
        {LANGUAGES.map((l) => (
          <Form.Dropdown.Item key={l.value} value={l.value} title={l.title} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown title="Interview Length" {...itemProps.duration}>
        {DURATIONS.map((d) => (
          <Form.Dropdown.Item key={d} value={String(d)} title={`${d} minutes`} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown title="Study Type" {...itemProps.researchType}>
        {RESEARCH_TYPES.map((t) => (
          <Form.Dropdown.Item key={t.value} value={t.value} title={t.title} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
