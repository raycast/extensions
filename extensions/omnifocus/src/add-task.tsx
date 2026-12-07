import { Action, ActionPanel, Form, Icon, LaunchProps, popToRoot, showToast, Toast } from "@raycast/api";
import { FormValidation, showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { addTask, AddTaskResult } from "./lib/api/add-task";
import { getProjects } from "./lib/api/list-projects";
import { listTags } from "./lib/api/list-tags";
import { ValidateRequirements } from "./lib/components/with-requirements";
import { getProjectLabel } from "./lib/types/project";
import { CreateOmniFocusTaskOptions } from "./lib/types/task";

interface FormValues extends CreateOmniFocusTaskOptions {
  tagsToCreate?: string;
  /** Drafts saved before projects were matched by id store the project's name here instead of `projectId`. */
  projectName?: string;
}

export default function Command(props: LaunchProps<{ draftValues: FormValues }>) {
  // The form loads tags and projects from OmniFocus, so only render it once the requirements check
  // (installed + Pro) has passed. Otherwise users without Pro get a load error instead of the explanation.
  return (
    <ValidateRequirements>
      <AddTaskForm draftValues={props.draftValues} />
    </ValidateRequirements>
  );
}

function parseTagsToCreate(input?: string) {
  return (input ?? "")
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function getWarnings(result: AddTaskResult) {
  const warnings: { title: string; message: string }[] = [];
  if (result.tagAssignmentFailed) {
    warnings.push({ title: "Task added without some tags", message: "Assign the missing tags in OmniFocus." });
  }
  if (result.projectAssignmentFailed) {
    warnings.push({
      title: "Task added to the inbox",
      message: "The project couldn't be assigned. Move the task in OmniFocus.",
    });
  }
  if (result.plannedDateUnsupported) {
    warnings.push({
      title: "Task added without a Planned Date",
      message:
        "Planned dates need OmniFocus 4.7 or later with a migrated database. Migrate it in OmniFocus Settings > Database, then set the date in OmniFocus.",
    });
  }
  return warnings;
}

function AddTaskForm({ draftValues }: { draftValues?: FormValues }) {
  // failureToastOptions only changes the title, keeping the built-in toast's Retry action.
  const { isLoading: tagsLoading, data: tags } = usePromise(listTags, [], {
    failureToastOptions: { title: "Couldn't load your OmniFocus tags" },
  });
  const { isLoading: projectsLoading, data: projects } = usePromise(getProjects, [], {
    failureToastOptions: { title: "Couldn't load your OmniFocus projects" },
  });

  const { handleSubmit, itemProps, setValue } = useForm<FormValues>({
    initialValues: draftValues,
    async onSubmit(values) {
      const { tagsToCreate, ...options } = values;
      // Build a new array: values.tags is the form's own state, so adding to it in place
      // would repeat the typed tags on every retry.
      const tags = [...new Set([...(options.tags ?? []), ...parseTagsToCreate(tagsToCreate)])];

      // Adding a task with tags and a project takes a few seconds, so show progress until it's done.
      const toast = await showToast({ style: Toast.Style.Animated, title: "Adding task…" });

      let result: AddTaskResult;
      try {
        result = await addTask({ ...options, tags });
      } catch (error) {
        await showFailureToast(error, { title: "Couldn't add the task" });
        return;
      }

      // The task exists from here on, so close the form even if a follow-up step failed:
      // submitting again would create a second task.
      const warnings = getWarnings(result);
      if (warnings.length === 1) {
        toast.style = Toast.Style.Failure;
        toast.title = warnings[0].title;
        toast.message = warnings[0].message;
      } else if (warnings.length > 1) {
        toast.style = Toast.Style.Failure;
        toast.title = "Task added with some details missing";
        toast.message = warnings.map((warning) => warning.message).join(" ");
      } else {
        toast.style = Toast.Style.Success;
        toast.title = "Task added!";
      }
      await popToRoot();
    },
    validation: {
      name: FormValidation.Required,
    },
  });

  // Restore the project selection of a draft saved by an older version, which stored the project's name.
  // Runs once, after the projects have loaded.
  const restoredLegacyProject = useRef(false);
  useEffect(() => {
    if (restoredLegacyProject.current || !projects) {
      return;
    }
    restoredLegacyProject.current = true;
    const legacyName = draftValues?.projectName;
    if (!legacyName || draftValues?.projectId) {
      return;
    }
    const match = projects.find((project) => project.name === legacyName);
    if (match) {
      setValue("projectId", match.id);
    }
  }, [projects, draftValues, setValue]);

  return (
    <Form
      isLoading={tagsLoading || projectsLoading}
      enableDrafts
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Task" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="Walk the cat" {...itemProps.name} autoFocus />
      <Form.Checkbox title="Flagged" label="Flagged" {...itemProps.flagged} />
      <Form.Separator />
      <Form.DatePicker title="Defer Date" {...itemProps.deferDate} id="deferDate" type={Form.DatePicker.Type.Date} />
      <Form.DatePicker
        title="Planned Date"
        {...itemProps.plannedDate}
        id="plannedDate"
        type={Form.DatePicker.Type.Date}
      />
      <Form.DatePicker title="Due Date" {...itemProps.dueDate} id="dueDate" type={Form.DatePicker.Type.Date} />
      <Form.Separator />
      <Form.TagPicker title="Tags" {...itemProps.tags}>
        {tags?.map((tag) => (
          <Form.TagPicker.Item key={tag} value={tag} title={tag} icon={{ source: Icon.Tag }} />
        ))}
      </Form.TagPicker>
      <Form.Description text="If you want to assign tags that don't exist yet, you can add them here. They will be created in OmniFocus." />
      <Form.TextField title="Tags to create" placeholder="tag1,tag2,tag3" {...itemProps.tagsToCreate} />
      <Form.Dropdown title="Projects" {...itemProps.projectId}>
        <Form.Dropdown.Item value="" title="No Project (Inbox)" />
        {projects?.map((p) => (
          <Form.Dropdown.Item key={p.id} value={p.id} title={getProjectLabel(p)} />
        ))}
      </Form.Dropdown>
      <Form.Separator />
      <Form.TextArea title="Note" {...itemProps.note} />
    </Form>
  );
}
