import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Icon,
  LocalStorage,
  Toast,
  getPreferenceValues,
  open,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import {
  desktopLink,
  discoverProjects,
  startThread,
  type Project,
  type Settings,
  type Thread,
} from "./t3.js";

type NewThreadValues = { project: string; prompt: string };
const lastProjectKey = "last-project";

export function NewThreadForm({
  initialProjectPath,
  onCreated,
}: {
  initialProjectPath?: string;
  onCreated?: () => void;
} = {}) {
  const { pop } = useNavigation();
  const settings = getPreferenceValues<Settings>();
  const { projectFolders } = settings;
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState("");
  const [promptError, setPromptError] = useState<string>();
  const [setupError, setSetupError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [created, setCreated] = useState<Pick<Thread, "threadId" | "link">>();
  const inFlight = useRef(false);

  useEffect(() => {
    async function initialize() {
      try {
        const available = await discoverProjects({ projectFolders });
        if (!available.length)
          throw new Error(
            "Add a T3 Code project folder in extension preferences.",
          );
        const last = await LocalStorage.getItem<string>(lastProjectKey);
        setProjects(available);
        setProject(
          available.find((entry) => entry.path === initialProjectPath)?.path ??
            available.find((entry) => entry.path === last)?.path ??
            available[0].path,
        );
      } catch (error) {
        setSetupError(String(error).replace(/^Error: /, ""));
      } finally {
        setLoading(false);
      }
    }
    void initialize();
  }, [initialProjectPath, projectFolders]);

  async function submit(values: NewThreadValues) {
    if (inFlight.current) return;
    const selected = projects.find((entry) => entry.path === values.project);
    const prompt = values.prompt.trim();
    if (!selected) return;
    if (!prompt) {
      setPromptError("Enter a prompt to start a thread.");
      return;
    }

    inFlight.current = true;
    setStarting(true);
    let thread: Pick<Thread, "threadId" | "link">;
    try {
      thread = await startThread(settings, selected, prompt);
      await LocalStorage.setItem(lastProjectKey, selected.path).catch(
        () => undefined,
      );
      onCreated?.();
      if (!onCreated) setCreated(thread);
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could Not Start Thread",
        message: String(error).replace(/^Error: /, ""),
      });
      return;
    } finally {
      inFlight.current = false;
      setStarting(false);
    }

    const link = desktopLink(thread.link);
    try {
      if (!link)
        throw new Error("T3 did not return a desktop link for this thread.");
      await open(link);
      await showToast({
        style: Toast.Style.Success,
        title: "T3 Thread Started",
      });
      if (onCreated) pop();
    } catch (error) {
      if (onCreated) setCreated(thread);
      await showToast({
        style: Toast.Style.Failure,
        title: "Thread Started but Could Not Open T3 Code",
        message: String(error).replace(/^Error: /, ""),
      });
    }
  }

  if (setupError) {
    return (
      <Detail
        markdown={setupError}
        actions={
          <ActionPanel>
            <Action
              title="Open Extension Preferences"
              icon={Icon.Gear}
              onAction={openExtensionPreferences}
            />
          </ActionPanel>
        }
      />
    );
  }

  if (created) {
    const local = desktopLink(created.link);
    return (
      <Detail
        markdown="## Thread started"
        actions={
          <ActionPanel>
            {local && <Action.Open title="Open in T3 Code" target={local} />}
            {created.link.startsWith("https://") && (
              <Action.OpenInBrowser
                title="Open Thread in Browser"
                url={created.link}
              />
            )}
            <Action.CopyToClipboard
              title="Copy Thread ID"
              content={created.threadId}
            />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <Form
      isLoading={loading || starting}
      actions={
        <ActionPanel>
          {!loading && !starting && (
            <Action.SubmitForm title="Start Thread" onSubmit={submit} />
          )}
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="project"
        title="Project"
        value={project}
        onChange={setProject}
      >
        {projects.map((entry) => (
          <Form.Dropdown.Item
            key={entry.path}
            value={entry.path}
            title={entry.name}
          />
        ))}
      </Form.Dropdown>
      <Form.TextArea
        id="prompt"
        title="Prompt"
        placeholder="What should T3 Code work on?"
        error={promptError}
        onChange={() => setPromptError(undefined)}
      />
    </Form>
  );
}

export default function NewThread() {
  return <NewThreadForm />;
}
