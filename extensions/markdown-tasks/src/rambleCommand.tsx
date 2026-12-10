import {
  Action,
  ActionPanel,
  closeMainWindow,
  Form,
  getPreferenceValues,
  Icon,
  LaunchProps,
  popToRoot,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { DateTime } from "luxon";
import { useEffect, useRef, useState } from "react";
import { TaskRoot } from "./api/taskRoot";
import { DraftTask, ProjectContext, saveDrafts, typedDraft } from "./api/ramble.service";
import { askForDrafts, canUseAI, loadProjectContext } from "./api/rambleAI";
import { getTaskSettings, getTaskRoot, TaskSettings } from "./api/taskSettings";
import { RambleReview } from "./components/tasks/RambleReview";

interface Values {
  text: string;
}

function useCaptureData() {
  const [settings] = useState(getTaskSettings);
  const [root, setRoot] = useState<TaskRoot>();
  const [projects, setProjects] = useState<ProjectContext[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const v = await getTaskRoot(settings);
        setRoot(v);
        setProjects(await loadProjectContext(v, settings));
      } catch (error) {
        await showToast({
          style: Toast.Style.Failure,
          title: "Couldn't load projects",
          message: error instanceof Error ? error.message : String(error),
        });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return { settings, root, projects, loading };
}

/** Turns text into drafts. Without AI, each line becomes an Inbox draft. Returns undefined (after a toast) on failure. */
async function readTasks(text: string, projects: ProjectContext[]): Promise<DraftTask[] | undefined> {
  if (!canUseAI()) {
    return text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => typedDraft(l));
  }
  try {
    const result = await askForDrafts(text, projects);
    if (!result.ok) throw new Error("AI response unreadable. Your text is still here; try again.");
    return result.tasks;
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Couldn't read tasks",
      message: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
}

/** True when the "skip review for single tasks" setting applies: one task, confident project, nothing to flag. */
function canSkipReview(drafts: DraftTask[]): boolean {
  const { review } = getPreferenceValues<Preferences.RambleCommand>();
  if (review !== "single" || drafts.length !== 1) return false;
  const [d] = drafts;
  return !d.suggestedProjectPath && d.warnings.length === 0;
}

async function saveDirectly(draft: DraftTask, root: TaskRoot, settings: TaskSettings): Promise<boolean> {
  const result = await saveDrafts([draft], {
    rootPath: root.path,
    inboxNotePath: settings.inboxNotePath,
    heading: settings.heading,
    position: settings.position,
    creationDate: settings.creationDate,
  });
  if (result.error) {
    await showToast({ style: Toast.Style.Failure, title: "Couldn't add task", message: result.error.message });
    return false;
  }
  const when = [
    draft.when && DateTime.fromISO(draft.when).toFormat("cccc, LLL d"),
    draft.due && `due ${DateTime.fromISO(draft.due).toFormat("cccc, LLL d")}`,
  ]
    .filter(Boolean)
    .join(", ");
  await showToast({
    style: Toast.Style.Success,
    title: `Added to ${draft.projectTitle ?? "Inbox"}`,
    message: `"${draft.title}"${when ? ` (${when})` : ""}`,
  });
  await popToRoot();
  await closeMainWindow();
  return true;
}

export default function RambleCommand(props: LaunchProps<{ arguments: Arguments.RambleCommand; draftValues: Values }>) {
  const { settings, root, projects, loading } = useCaptureData();
  const { push } = useNavigation();
  const [thinking, setThinking] = useState(false);
  // Text typed inline in Raycast (or via fallback command) skips the text box and goes straight to review.
  const inlineText = (props.arguments?.text || props.fallbackText || "").trim();
  const [inlineDrafts, setInlineDrafts] = useState<DraftTask[]>();
  const started = useRef(false);

  async function process(text: string): Promise<DraftTask[] | undefined> {
    if (!root) return undefined;
    setThinking(true);
    try {
      const drafts = await readTasks(text, projects);
      if (!drafts) return undefined;
      if (canSkipReview(drafts) && (await saveDirectly(drafts[0], root, settings))) return undefined;
      return drafts;
    } finally {
      setThinking(false);
    }
  }

  useEffect(() => {
    if (!inlineText || loading || !root || started.current) return;
    started.current = true;
    process(inlineText).then((drafts) => drafts && setInlineDrafts(drafts));
  }, [loading, root]);

  if (inlineDrafts && root) {
    return <RambleReview initialDrafts={inlineDrafts} root={root} settings={settings} projects={projects} />;
  }

  async function submit(values: Values) {
    const text = values.text.trim();
    if (!text) {
      await showToast({ style: Toast.Style.Failure, title: "Say or type some tasks first" });
      return;
    }
    if (!root || loading) {
      await showToast({ style: Toast.Style.Failure, title: "Still loading projects" });
      return;
    }
    // On failure the form stays put so the ramble isn't lost.
    const drafts = await process(text);
    if (drafts) push(<RambleReview initialDrafts={drafts} root={root} settings={settings} projects={projects} />);
  }

  return (
    <Form
      isLoading={loading || thinking}
      enableDrafts
      navigationTitle="Ramble"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Review Tasks" icon={Icon.Wand} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="text"
        title="Tasks"
        placeholder="Talk it through: several tasks, dates, projects, corrections. Dictate with Fn Fn."
        info="Say as much as you like. Corrections like 'actually make that Friday' or 'scratch that' are applied. You review everything before it's saved."
        defaultValue={props.draftValues?.text ?? (inlineText || undefined)}
        autoFocus
      />
    </Form>
  );
}
