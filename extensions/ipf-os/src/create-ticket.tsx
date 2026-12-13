import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { startTransition, useActionState, useRef, useState } from "react";

import { listProjects, listSprints } from "./lib/api/directory";
import { describeError } from "./lib/api/errors";
import { createTicket } from "./lib/api/tickets";
import { TICKET_TYPES, TYPE_LABELS, type TicketType } from "./lib/domain/enums";
import { derivePriority } from "./lib/domain/priority";
import { useDirectory } from "./lib/hooks/use-directory";
import { useSession } from "./lib/hooks/use-session";
import { priorityLabel, userAvatar } from "./lib/ui/presentation";
import { AuthErrorView } from "./views/auth-error";
import { TicketDetail } from "./views/ticket-detail";

interface FormValues {
  title: string;
  description: string;
  type: string;
  owningDepartmentId: string;
  assigneeUserId: string;
  projectId: string;
  sprintId: string;
  dueDate: Date | null;
  needsResponse: boolean;
}

export default function CreateTicketCommand() {
  const { push } = useNavigation();
  const { session, error: sessionError, revalidate: retrySession } = useSession();
  const hasSession = Boolean(session);
  const { lookup, isLoading: isDirectoryLoading } = useDirectory({ execute: hasSession });

  const { data: projects } = useCachedPromise(listProjects, [], { execute: hasSession, keepPreviousData: true });
  const [projectId, setProjectId] = useState<string>("");
  const [sprintId, setSprintId] = useState<string>("");
  const { data: sprints } = useCachedPromise(listSprints, [projectId], {
    execute: hasSession && projectId.length > 0,
    keepPreviousData: false,
  });

  const [dueDate, setDueDate] = useState<Date | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const submissionInFlight = useRef(false);
  const [submissionError, dispatchSubmit, isSubmitting] = useActionState<string | undefined, FormValues>(
    async (_previousError, values) => {
      let ticket;
      try {
        ticket = await createTicket({
          title: values.title.trim(),
          description: values.description.trim(),
          type: values.type as TicketType,
          owningDepartmentId: values.owningDepartmentId,
          assigneeUserId: values.assigneeUserId || undefined,
          projectId: values.projectId || undefined,
          sprintId: values.projectId ? values.sprintId || undefined : undefined,
          dueDate: values.dueDate ? values.dueDate.toISOString() : undefined,
          needsResponse: values.needsResponse,
        });
      } catch (error) {
        return describeError(error);
      } finally {
        submissionInFlight.current = false;
      }

      void showToast({ style: Toast.Style.Success, title: "Ticket created", message: ticket.ticketNumber }).catch(
        () => undefined,
      );
      push(<TicketDetail ticketId={ticket.id} />);
      return undefined;
    },
    undefined,
  );

  if (sessionError) {
    return <AuthErrorView error={sessionError} onRetry={retrySession} />;
  }

  const clearError = (field: string) => setErrors((current) => ({ ...current, [field]: undefined }));

  const submit = (values: FormValues) => {
    if (submissionInFlight.current || isSubmitting) return;
    const nextErrors: Record<string, string | undefined> = {};

    if (!values.title.trim()) nextErrors.title = "Give the ticket a title";
    if (!values.description.trim()) nextErrors.description = "Describe what needs attention";
    if (!values.owningDepartmentId) nextErrors.owningDepartmentId = "Choose an owning department";
    if (values.dueDate && values.dueDate.getTime() <= Date.now()) {
      nextErrors.dueDate = "Choose a future date and time. Today is allowed if the time is still ahead.";
    }

    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    submissionInFlight.current = true;
    startTransition(() => dispatchSubmit(values));
  };

  const derived = derivePriority(dueDate);

  return (
    <Form
      isLoading={isDirectoryLoading || isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Ticket" icon={Icon.Plus} onSubmit={submit} />
          {submissionError && !isSubmitting ? (
            <Action.CopyToClipboard title="Copy Error" content={submissionError} />
          ) : null}
          <ActionPanel.Section title="Due Date">
            {[1, 2, 4, 24].map((hours) => (
              <Action
                key={hours}
                title={hours === 24 ? "In 1 Day" : `In ${hours} ${hours === 1 ? "Hour" : "Hours"}`}
                icon={Icon.Clock}
                onAction={() => {
                  setDueDate(new Date(Date.now() + hours * 3_600_000));
                  clearError("dueDate");
                }}
              />
            ))}
            <Action
              title="Clear Due Date"
              icon={Icon.XMarkCircle}
              onAction={() => {
                setDueDate(null);
                clearError("dueDate");
              }}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      {submissionError && !isSubmitting ? (
        <Form.Description title="Could not create ticket" text={submissionError} />
      ) : null}
      <Form.TextField
        id="title"
        title="Ticket Title"
        placeholder="Briefly summarize the request or issue"
        error={errors.title}
        onChange={() => clearError("title")}
      />

      <Form.TextArea
        id="description"
        title="Description"
        placeholder="What happened, and what should happen instead"
        info="Everyone who can read the ticket can read this description."
        error={errors.description}
        onChange={() => clearError("description")}
        enableMarkdown
      />

      <Form.Dropdown id="type" title="Ticket Type" defaultValue="GENERAL_SUPPORT" storeValue>
        {TICKET_TYPES.map((value) => (
          <Form.Dropdown.Item key={value} value={value} title={TYPE_LABELS[value]} />
        ))}
      </Form.Dropdown>

      <Form.Dropdown
        id="owningDepartmentId"
        title="Department"
        error={errors.owningDepartmentId}
        onChange={() => clearError("owningDepartmentId")}
        storeValue
      >
        {lookup.departments.map((department) => (
          <Form.Dropdown.Item key={department.id} value={department.id} title={department.name} />
        ))}
      </Form.Dropdown>

      <Form.Separator />

      <Form.Dropdown
        id="assigneeUserId"
        title="Assignee"
        info="Left unassigned, the ticket routes itself to the department manager, or to the PMO and project manager when a project is set."
      >
        <Form.Dropdown.Item value="" title="Unassigned (Auto-Route)" icon={Icon.Wand} />
        {lookup.users.map((user) => (
          <Form.Dropdown.Item
            key={user.id}
            value={user.id}
            title={user.displayName}
            icon={userAvatar(user.displayName)}
          />
        ))}
      </Form.Dropdown>

      {projects && projects.length > 0 ? (
        <Form.Dropdown
          id="projectId"
          title="Project"
          value={projectId}
          onChange={(value) => {
            setProjectId(value);
            setSprintId("");
          }}
        >
          <Form.Dropdown.Item value="" title="No Project" />
          {projects.map((project) => (
            <Form.Dropdown.Item key={project.id} value={project.id} title={project.name} />
          ))}
        </Form.Dropdown>
      ) : null}

      {projectId && sprints && sprints.length > 0 ? (
        <Form.Dropdown
          id="sprintId"
          title="Sprint"
          value={sprintId}
          onChange={setSprintId}
          info="Only open sprints can accept new tickets."
        >
          <Form.Dropdown.Item value="" title="Project Backlog" />
          {sprints.map((sprint) => (
            <Form.Dropdown.Item key={sprint.id} value={sprint.id} title={sprint.label} />
          ))}
        </Form.Dropdown>
      ) : null}

      <Form.Separator />

      <Form.DatePicker
        id="dueDate"
        title="Due Date"
        type={Form.DatePicker.Type.DateTime}
        value={dueDate}
        onChange={(value) => {
          setDueDate(value);
          clearError("dueDate");
        }}
        error={errors.dueDate}
      />

      <Form.Description
        title="Priority"
        text={
          dueDate
            ? `${priorityLabel(derived)} — set by how soon this is due.`
            : `${priorityLabel(derived)} — set by how soon this is due. Without a due date, tickets are Normal.`
        }
      />

      <Form.Checkbox
        id="needsResponse"
        title="Follow-Up"
        label="Needs response — notify me when closed"
        info="You are told when someone else closes this ticket."
      />
    </Form>
  );
}
