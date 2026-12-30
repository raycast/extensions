import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
  popToRoot,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState, useRef } from "react";
import { signIn, SIGN_IN_REQUIRED } from "./auth";
import { fetchView, preferences, writeItem, PRO_REQUIRED } from "./nirvana";
import {
  buildChanges,
  captureArea,
  defaults,
  label,
  localDate,
  ownTags,
  type Config,
  type Destination,
  type Task,
  type Snapshot,
} from "./model";
import { notifyChange } from "./revision";

type Props = {
  task?: Task;
  config?: Config;
  project?: Task;
  source?: Snapshot;
  onSaved?: () => void;
  initialName?: string;
};

const destinations: Destination[] = ["inbox", "next", "waiting", "scheduled", "later", "someday"];
export function Editor({ task, config = defaults("inbox"), project, source, onSaved, initialName }: Props) {
  const { pop } = useNavigation();
  const [saving, setSaving] = useState(false);
  const locked = useRef(false);
  const [isProject, setIsProject] = useState(
    task ? task.type === "project" : config.view === "projects" && !project,
  );
  const [parent, setParent] = useState(task?.project?.id || project?.id || "");
  const [list, setList] = useState<Destination>(() => {
    const value = task?.list || config.view;
    if (destinations.includes(value as Destination)) return value as Destination;
    return project || value === "focus" ? "next" : "inbox";
  });
  const [focus, setFocus] = useState(task ? task.focus_reason === "starred" : config.view === "focus");
  const [expanded, setExpanded] = useState(
    Boolean(task?.reminder || task?.due || task?.note?.present || config.view === "deadlines"),
  );
  const defaultArea = captureArea(config, project?.areas.length ? undefined : preferences().captureArea);
  const [tags, setTags] = useState<string[]>(() =>
    task
      ? ownTags(task)
      : [defaultArea, config.tag].filter(
          (tag) =>
            tag &&
            !project?.areas.includes(tag) &&
            !project?.contexts?.includes(tag) &&
            !project?.people?.includes(tag),
        ),
  );
  const [title, setTitle] = useState(task?.name || initialName || "");
  const [note, setNote] = useState(task?.note?.text || "");
  const [start, setStart] = useState(localDate(task?.start));
  const [due, setDue] = useState(localDate(task?.due));
  const [reminder, setReminder] = useState(task?.reminder ? new Date(task.reminder) : null);
  const [waiting, setWaiting] = useState(task?.waiting_for || "");
  const [validation, setValidation] = useState<string>();
  const {
    data: catalog,
    error: catalogError,
    isLoading,
    revalidate,
  } = usePromise(
    async () => (source && !source.preview && config.view === "projects" ? source : fetchView("projects")),
    [],
    {
      onError: () => {
        /* Render the connection action in the form. */
      },
    },
  );
  const error = catalogError?.message;
  const options = catalog || source;
  const projectOptions = new Map<string, string>();
  if (task?.project?.id) projectOptions.set(task.project.id, task.project.name || "Current Project");
  if (project) projectOptions.set(project.id, project.name);
  for (const row of catalog?.tasks || [])
    if (row.type === "project" && !row.done) projectOptions.set(row.id, row.name);
  const knownTags = new Set(
    [...(options?.areas || []), ...(options?.contexts || []), ...(options?.people || [])].map((t) => t.name),
  );
  const missing = tags.filter((tag) => !knownTags.has(tag));
  const selectedProject = catalog?.tasks.find((t) => t.id === parent);
  const inherited =
    task && parent === task.project?.id
      ? task.inherited || []
      : [
          ...(selectedProject?.areas || []),
          ...(selectedProject?.contexts || []),
          ...(selectedProject?.people || []),
        ];
  const canEditNote = !task?.note?.present || typeof task.note.text === "string";
  const type = isProject ? "Project" : "Task";
  const submit = async () => {
    if (locked.current) return;
    let changes;
    try {
      if (!task && !options && tags.length) throw new Error("Wait for Nirvana to load your Areas.");
      if (!task && missing.length) throw new Error("Check the selected tags or default Area.");
      changes = buildChanges(
        {
          title,
          note: canEditNote ? note : undefined,
          tags,
          project: parent,
          list,
          start,
          due,
          reminder,
          waiting,
          focus,
        },
        task,
        isProject,
      );
    } catch (e) {
      setValidation(e instanceof Error ? e.message : "Check the fields.");
      return;
    }
    if (task && !Object.keys(changes).length) {
      pop();
      return;
    }
    locked.current = true;
    setSaving(true);
    let hint;
    try {
      hint = await writeItem(changes, task?.id, isProject ? "project" : "task");
    } catch (cause) {
      locked.current = false;
      setSaving(false);
      await showFailureToast(new Error("Check Nirvana before retrying."), {
        title: "Save Could Not Be Confirmed",
        message:
          cause instanceof Error && [SIGN_IN_REQUIRED, PRO_REQUIRED].includes(cause.message)
            ? cause.message
            : "Check Nirvana before retrying.",
      });
      return;
    }
    onSaved?.();
    if (onSaved) pop();
    else await popToRoot();
    await showToast({
      style: Toast.Style.Success,
      title: `${type} ${task ? "Updated" : "Created"}`,
      message: hint,
    });
  };
  const retryLoad = async () => {
    if (error === SIGN_IN_REQUIRED) {
      try {
        await signIn();
        await notifyChange();
      } catch {
        await showFailureToast(new Error("Check your connection and try again."), {
          title: "Could Not Sign In",
        });
        return;
      }
    }
    await revalidate();
  };
  return (
    <Form
      {...(onSaved ? { navigationTitle: task ? `Edit ${type}` : `New ${type}` } : {})}
      isLoading={saving || isLoading}
      actions={
        <ActionPanel>
          {error && !source ? (
            <Action
              title={error === SIGN_IN_REQUIRED ? "Sign in to Nirvana" : "Retry"}
              icon={error === SIGN_IN_REQUIRED ? Icon.Person : Icon.ArrowClockwise}
              onAction={retryLoad}
            />
          ) : (
            <Action.SubmitForm
              title={task ? "Save Changes" : `Create ${type}`}
              onSubmit={submit}
              icon={Icon.Checkmark}
            />
          )}
          {!task && !project && (
            <Action
              title={isProject ? "Create a Task Instead" : "Create a Project Instead"}
              icon={Icon.Switch}
              onAction={() => setIsProject(!isProject)}
            />
          )}
          {error && (
            <Action title="Connection Settings" icon={Icon.Gear} onAction={openExtensionPreferences} />
          )}
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Title"
        value={title}
        onChange={(v) => {
          setTitle(v);
          setValidation(undefined);
        }}
        autoFocus
        placeholder={isProject ? "Project name" : "What needs doing?"}
      />
      {validation && <Form.Description text={validation} />}
      {error && <Form.Description text={error} />}
      {!isProject && (
        <Form.Dropdown
          id="list"
          title="List"
          value={parent && list === "inbox" ? "next" : list}
          onChange={(value) => setList(value as Destination)}
        >
          {destinations
            .filter((v) => !parent || v !== "inbox")
            .map((v) => (
              <Form.Dropdown.Item key={v} title={label(v)} value={v} />
            ))}
        </Form.Dropdown>
      )}
      {!isProject && list === "scheduled" && (
        <Form.DatePicker
          id="start"
          title="Start"
          type={Form.DatePicker.Type.Date}
          value={start}
          onChange={setStart}
        />
      )}
      {!isProject && list === "waiting" && (
        <Form.TextField
          id="waiting"
          placeholder="Person or next step"
          title="Waiting For"
          value={waiting}
          onChange={setWaiting}
        />
      )}
      {!isProject && (
        <Form.Dropdown
          id="project"
          title="Project"
          value={parent}
          onChange={(id) => {
            setParent(id);
            if (id && list === "inbox") setList("next");
            const chosen = catalog?.tasks.find((t) => t.id === id);
            if (chosen && !task) {
              const inheritedTags = new Set([
                ...chosen.areas,
                ...(chosen.contexts || []),
                ...(chosen.people || []),
              ]);
              setTags((old) => old.filter((t) => !inheritedTags.has(t)));
            }
          }}
        >
          <Form.Dropdown.Item title="No Project" value="" />
          {[...projectOptions].map(([id, name]) => (
            <Form.Dropdown.Item key={id} value={id} title={name} />
          ))}
        </Form.Dropdown>
      )}
      <Form.TagPicker
        id="tags"
        title="Areas & Tags"
        value={tags}
        onChange={setTags}
        placeholder="Select an Area, context or person"
      >
        {missing.map((tag) => (
          <Form.TagPicker.Item key={tag} value={tag} title={tag} />
        ))}
        {(["areas", "contexts", "people"] as const).flatMap((group) =>
          (options?.[group] || [])
            .filter((t) => isProject || !inherited.includes(t.name) || tags.includes(t.name))
            .map((t) => (
              <Form.TagPicker.Item
                key={t.name}
                title={t.name}
                icon={group === "areas" ? Icon.Folder : group === "contexts" ? Icon.Tag : Icon.Person}
                value={t.name}
              />
            )),
        )}
      </Form.TagPicker>
      {!isProject && inherited.length > 0 && (
        <Form.Description title="From Project" text={inherited.join(" · ")} />
      )}
      {!isProject && list !== "scheduled" && (
        <Form.Checkbox id="focus" label="Add to Focus" value={focus} onChange={setFocus} />
      )}
      <Form.Checkbox
        id="more"
        label={isProject ? "Notes and deadline" : "Notes, deadline and reminder"}
        value={expanded}
        onChange={setExpanded}
      />
      {expanded && canEditNote && (
        <Form.TextArea
          id="note"
          placeholder="Add details or links"
          title="Notes"
          value={note}
          onChange={setNote}
        />
      )}
      {expanded && (
        <Form.DatePicker
          id="due"
          title="Deadline"
          type={Form.DatePicker.Type.Date}
          value={due}
          onChange={setDue}
        />
      )}
      {expanded && !isProject && (
        <Form.DatePicker id="reminder" title="Reminder" value={reminder} onChange={setReminder} />
      )}
    </Form>
  );
}
