import { Action, ActionPanel, Form, Icon, Keyboard } from "@raycast/api";
import { showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { api, snowtimeUrl } from "../api";
import { detectTicket, TICKET_PATTERN } from "../lib/tickets";
import {
  pickOrganization,
  rememberedOrganization,
  rememberedProject,
  rememberOrganization,
} from "../settings/organization";
import { startTimer } from "../timer/start";
import { showApiFailure } from "./failure-toast";
import { projectIcon } from "./project-icon";

const TICKET_INFO = "Left empty, a ticket key in the description, such as ABC-123, becomes the ticket.";
const PROJECT_INFO = "Remembered for the next timer. Changing the organization clears it.";
const NO_PROJECT = "";

export interface TimerFormProps {
  // Only for a pushed form; on a command's root view, Raycast shows the command's title.
  navigationTitle?: string;
  // A note above the fields, such as which entry Continue Timer continues.
  intro?: string;
  description?: string;
  ticket?: string | null;
  // The project to preselect: an id, null for no project, or undefined for the remembered one.
  projectId?: string | null;
  organizationId?: string;
}

// The organization passed in is one the user no longer belongs to, such as the one of a
// timer Snowtime failed to stop when they left. The form starts nothing rather than move
// the work to another organization (docs/architecture/README.md, "Organizations").
class OrganizationGone extends Error {
  constructor() {
    super("You are not a member of this organization.");
  }
}

// The organizations, and the one the form starts in: the one passed in, else the remembered
// one.
async function loadOrganizations(passed?: string) {
  const { organizations } = await api().me();
  if (passed && !organizations.some((org) => org.id === passed)) throw new OrganizationGone();
  const initial = passed ?? (await rememberedOrganization(organizations))?.id;
  return { organizations, initialId: initial };
}

interface Values {
  description: string;
  ticket: string;
  projectId: string;
}

// The timer form (docs/architecture/README.md, "Starting and continuing"). Start Timer
// pushes it, Continue Timer opens it, and Recent Entries' Edit and Start pushes it.
export function TimerForm(props: TimerFormProps) {
  const [organizationId, setOrganizationId] = useState(props.organizationId);
  // The organization the Project field was last preselected for, and whether the user
  // changed the organization, which leaves the field at No project.
  const projectsSetFor = useRef<string>(undefined);
  const organizationChanged = useRef(false);

  const orgs = useCachedPromise(loadOrganizations, [props.organizationId], {
    onError: (error) =>
      showApiFailure(error, {
        title: error instanceof OrganizationGone ? "Can't start in this organization" : "Couldn't load organizations",
      }),
  });
  const organizations = orgs.data?.organizations ?? [];
  const organization = pickOrganization(organizations, organizationId ?? orgs.data?.initialId);

  const projects = useCachedPromise(
    async (id: string) => ({ organizationId: id, projects: await api().projects(id) }),
    [organization?.id ?? ""],
    {
      execute: !!organization,
      onError: (error) =>
        showApiFailure(error, { title: "Couldn't load projects", organizationSlug: organization?.slug }),
    },
  );
  // The projects of the organization shown, not of the one before it.
  const projectList =
    organization && projects.data?.organizationId === organization.id ? projects.data.projects : undefined;

  const { handleSubmit, itemProps, setValue } = useForm<Values>({
    initialValues: { description: props.description ?? "", ticket: props.ticket ?? "", projectId: NO_PROJECT },
    validation: {
      description: (value) => (value && value.trim().length > 500 ? "Use at most 500 characters." : undefined),
      ticket: (value) =>
        value?.trim() && !TICKET_PATTERN.test(value.trim()) ? "Use a ticket key such as ABC-123." : undefined,
    },
    async onSubmit(values) {
      const target = organization ?? (await organizationOnSubmit());
      if (!target) return;
      let description = values.description.trim();
      let ticket = values.ticket.trim() || null;
      // A ticket the user typed is never replaced (docs/architecture/README.md, "Tickets from
      // the description").
      if (!ticket) ({ description, ticket } = detectTicket(description, new Set(), null));
      const project = projectList?.find((p) => p.id === values.projectId) ?? null;
      await startTimer(target, { description, ticket, project });
    },
  });

  // A submit before the organizations loaded, or after loading them failed, reads them
  // itself, so ↵ always starts the timer or says why it can't. The Project field shows No
  // project until they load, so the timer starts without one.
  async function organizationOnSubmit() {
    try {
      const { organizations, initialId } = await loadOrganizations(props.organizationId);
      const found = pickOrganization(organizations, initialId);
      if (!found) {
        await showFailureToast("Join or create an organization in Snowtime to start a timer.", {
          title: "No organizations",
        });
      }
      return found;
    } catch (error) {
      await showApiFailure(error, { title: "Couldn't start timer" });
      return undefined;
    }
  }

  // Once an organization's projects load, preselect the project: none after the user changed
  // the organization, else the one passed in, else the remembered one, if still listed.
  useEffect(() => {
    const list = projectList;
    if (!organization || !list || projectsSetFor.current === organization.id) return;
    projectsSetFor.current = organization.id;
    if (organizationChanged.current) return setValue("projectId", NO_PROJECT);
    if (props.projectId !== undefined) {
      return setValue(
        "projectId",
        list.some((p) => p.id === props.projectId) ? (props.projectId ?? NO_PROJECT) : NO_PROJECT,
      );
    }
    rememberedProject(organization.id, list).then((project) => setValue("projectId", project?.id ?? NO_PROJECT));
  }, [organization?.id, projectList]);

  function changeOrganization(id: string) {
    if (!organization || id === organization.id) return;
    organizationChanged.current = true;
    setValue("projectId", NO_PROJECT);
    setOrganizationId(id);
    rememberOrganization(id);
  }

  const noProjects = projectList?.length === 0;
  // Start Timer's list fills in the description, so the cursor waits in Ticket, unless the
  // list already found one. Continue Timer, with its note, opens at the description.
  const focusTicket = !!props.description && !props.ticket && !props.intro;

  return (
    <Form
      navigationTitle={props.navigationTitle}
      isLoading={orgs.isLoading || projects.isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Start Timer" icon={Icon.Play} onSubmit={handleSubmit} />
          <Action.OpenInBrowser
            title="Open Snowtime"
            url={snowtimeUrl(organization ? `/${organization.slug}` : "")}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
        </ActionPanel>
      }
    >
      {props.intro && <Form.Description text={props.intro} />}
      <Form.TextField
        title="Description"
        placeholder="What are you working on?"
        autoFocus={!focusTicket}
        {...itemProps.description}
      />
      <Form.TextField
        title="Ticket"
        placeholder="ABC-123"
        info={TICKET_INFO}
        autoFocus={focusTicket}
        {...itemProps.ticket}
      />
      <Form.Dropdown
        title="Project"
        info={noProjects && organization ? `${organization.name} has no projects you can log time on.` : PROJECT_INFO}
        {...itemProps.projectId}
      >
        <Form.Dropdown.Item value={NO_PROJECT} title="No project" icon={projectIcon(null)} />
        {projectList?.map((project) => (
          <Form.Dropdown.Item key={project.id} value={project.id} title={project.name} icon={projectIcon(project)} />
        ))}
      </Form.Dropdown>
      {organizations.length > 1 && organization && (
        <>
          <Form.Separator />
          <Form.Dropdown
            id="organizationId"
            title="Organization"
            info="Remembered for every command."
            value={organization.id}
            onChange={changeOrganization}
          >
            {organizations.map((org) => (
              <Form.Dropdown.Item key={org.id} value={org.id} title={org.name} icon={Icon.Building} />
            ))}
          </Form.Dropdown>
        </>
      )}
    </Form>
  );
}
