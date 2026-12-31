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

function DraftCreated(props: { study: Study; settings: Settings; settingsError?: string }) {
  const [study, setStudy] = useState(props.study);
  const [settingsError, setSettingsError] = useState(props.settingsError);
  const [isSaving, setIsSaving] = useState(false);

  async function retrySettings() {
    setIsSaving(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Saving language and interview length" });
    try {
      setStudy(await saveDraftSettings(study, props.settings.language, props.settings.duration));
      setSettingsError(undefined);
      toast.style = Toast.Style.Success;
      toast.title = "Language and interview length saved";
    } catch (error) {
      setSettingsError(errorMessage(error) || "Frank AI Researcher could not save the language and interview length.");
      toast.style = Toast.Style.Failure;
      toast.title = "Could not save language and interview length";
      toast.message = errorMessage(error);
    } finally {
      setIsSaving(false);
    }
  }

  const markdown = [
    `# ${study.name}`,
    "",
    "Your study is saved in Frank as a **draft**. Nobody can take it and no credits are spent until you publish it in Frank.",
    "",
    ...(settingsError
      ? [
          "**The draft was created, but its language and interview length could not be saved.** Use Retry Saving Language and Length to finish this same draft, or set them in Frank.",
          "",
          `Frank said: ${settingsError}`,
          "",
        ]
      : []),
    "Next: open Frank, review the questions, then publish to get the interview link you share with participants.",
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
          <Action.OpenInBrowser title="Open Frank" url={FRANK_APP_URL} />
          <Action.CopyToClipboard title="Copy Study ID" content={study.id} />
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const { push } = useNavigation();
  // A draft that was created but whose language and length were not saved. Submitting again
  // finishes this draft instead of creating a second one.
  const unfinished = useRef<Study | undefined>(undefined);
  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { language: "en", duration: "10", researchType: "discovery" },
    validation: {
      name: FormValidation.Required,
      goal: FormValidation.Required,
      audience: FormValidation.Required,
      questions: (value) => (value && lines(value).length > 0 ? undefined : "Add at least one question"),
    },
    async onSubmit(values) {
      const settings: Settings = { language: values.language, duration: Number(values.duration) };
      const pending = unfinished.current;
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: pending ? "Saving language and interview length" : "Creating draft study in Frank",
      });
      try {
        let study: Study;
        let settingsError: string | undefined;
        if (pending) {
          try {
            study = await saveDraftSettings(pending, settings.language, settings.duration);
          } catch (error) {
            study = pending;
            settingsError =
              errorMessage(error) || "Frank AI Researcher could not save the language and interview length.";
          }
        } else {
          const result = await createDraftStudy({
            name: values.name.trim(),
            goals: lines(values.goal),
            audience: values.audience.trim(),
            questions: lines(values.questions),
            language: settings.language,
            duration: settings.duration,
            researchType: values.researchType,
          });
          study = result.study;
          settingsError = result.settingsSaved
            ? undefined
            : result.settingsError || "Frank AI Researcher could not save the language and interview length.";
        }
        unfinished.current = settingsError ? study : undefined;
        if (settingsError) {
          toast.style = Toast.Style.Failure;
          toast.title = "Draft created, but language and length were not saved";
          toast.message = settingsError;
        } else {
          toast.style = Toast.Style.Success;
          toast.title = "Draft study created";
        }
        push(<DraftCreated study={study} settings={settings} settingsError={settingsError} />);
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not create the study";
        toast.message = errorMessage(error);
      }
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Draft Study" icon={Icon.Microphone} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="A Frank AI Researcher account is required. Frank AI Researcher runs voice interviews, with optional participant video. This creates a draft; you publish it in Frank AI Researcher." />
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
