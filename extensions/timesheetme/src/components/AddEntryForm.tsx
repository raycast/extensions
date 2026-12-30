import { Action, ActionPanel, Form, Icon, Toast, popToRoot, showToast } from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import { useEffect } from "react";
import { formatMinutes, indexProjects, localDay, parseDuration } from "../lib/model";
import { openInApp, showError, tsm } from "../lib/tsm";

interface Values {
  target: string; // "<customer id>\u0000<project id>"
  activity: string;
  duration: string;
  date: Date | null;
}

const SEP = "\u0000";

async function loadTargets() {
  const [projects, customers] = await Promise.all([tsm().getProjects(), tsm().getCustomers()]);
  // As in the app's Add Entry dialog: a manual entry needs a customer, so only projects linked to one
  return indexProjects(projects, customers).filter((p) => p.customer);
}

/**
 * Logs time that no capture saw: a call, a meeting away from the computer, travel billed to a customer.
 * Used by the Add Time Entry command and pushed from Today / Search Projects with a project already chosen.
 */
export function AddEntryForm({
  projectId,
  date,
  onAdded,
  navigationTitle,
}: {
  projectId?: string;
  date?: Date;
  onAdded?: () => void;
  /** Only when pushed from another view: a command's root view keeps the title Raycast gives it */
  navigationTitle?: string;
}) {
  const {
    data: targets,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(loadTargets, [], {
    keepPreviousData: true,
    onError: (e) => showError(e, "Could not load projects"),
  });
  const initial = targets?.find((p) => p.id === projectId);

  const { handleSubmit, itemProps, setValue } = useForm<Values>({
    initialValues: {
      target: initial?.customer ? `${initial.customer.id}${SEP}${initial.id}` : undefined,
      activity: "",
      duration: "",
      date: date ?? new Date(),
    },
    validation: {
      target: (value) => (!value ? "Choose a project" : undefined),
      activity: (value) => (!value?.trim() ? "Describe the activity" : undefined),
      duration: (value) => (!value || parseDuration(value) === null ? "Use 1h30, 45m, 1:15 or 2" : undefined),
    },
    async onSubmit(values) {
      const [customerId, pid] = values.target.split(SEP);
      const project = targets?.find((p) => p.id === pid && p.customer?.id === customerId);
      if (!project?.customer) return;
      const minutes = parseDuration(values.duration) as number;
      const day = localDay(values.date ?? new Date());
      const toast = await showToast({ style: Toast.Style.Animated, title: "Adding entry" });
      try {
        await tsm().addEntry(day, {
          customer_id: project.customer.id,
          customer_name: project.customer.name,
          project_id: project.id,
          project_name: project.name,
          activity: values.activity.trim(),
          duration_hours: Math.floor(minutes / 60),
          duration_minutes: minutes % 60,
        });
        toast.style = Toast.Style.Success;
        toast.title = `Added ${formatMinutes(minutes)} on ${project.name}`;
        toast.primaryAction = { title: "Open in TimesheetMe", onAction: () => openInApp(`timesheet/${day}`) };
        onAdded?.();
        await popToRoot({ clearSearchBar: true });
      } catch (e) {
        toast.hide();
        await showError(e, "Could not add the entry");
      }
    },
  });

  // The project list arrives after the first render: select the requested project then
  useEffect(() => {
    if (initial?.customer && !itemProps.target.value) setValue("target", `${initial.customer.id}${SEP}${initial.id}`);
  }, [initial?.id]);

  const byCustomer = new Map<string, NonNullable<typeof targets>>();
  for (const p of targets || []) {
    const key = p.customer?.name || "";
    byCustomer.set(key, [...(byCustomer.get(key) || []), p]);
  }
  const minutes = parseDuration(itemProps.duration.value || "");

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Entry" icon={Icon.Plus} onSubmit={handleSubmit} />
          {error && <Action title="Reload Projects" icon={Icon.ArrowClockwise} onAction={revalidate} />}
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Project" {...itemProps.target} storeValue={!projectId}>
        {[...byCustomer.entries()].map(([customer, projects]) => (
          <Form.Dropdown.Section key={customer} title={customer}>
            {projects.map((p) => (
              <Form.Dropdown.Item
                key={`${p.customer?.id}${SEP}${p.id}`}
                value={`${p.customer?.id}${SEP}${p.id}`}
                title={p.name}
                keywords={[customer]}
              />
            ))}
          </Form.Dropdown.Section>
        ))}
      </Form.Dropdown>
      <Form.TextArea title="Activity" placeholder="Call with the client about the roadmap" {...itemProps.activity} />
      <Form.TextField
        title="Duration"
        placeholder="1h30, 45m, 1:15"
        info={
          minutes ? `${formatMinutes(minutes)} will be logged` : "A bare number up to 12 is hours, above is minutes"
        }
        {...itemProps.duration}
      />
      <Form.DatePicker title="Day" type={Form.DatePicker.Type.Date} {...itemProps.date} />
    </Form>
  );
}
