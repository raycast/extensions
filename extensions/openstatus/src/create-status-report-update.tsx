import { Action, ActionPanel, Detail, Form, Icon, showToast } from "@raycast/api";
import { useState } from "react";
import { FormValidation, showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import { addStatusReportUpdate, getPageComponent, listStatusReports } from "./api/client";
import { Impact, impactLabels, StatusReportStatus } from "./api/schema";

type FormValues = {
  status: string;
  message: string;
  date: Date | null;
  statusReportId: string;
  notify: boolean;
};

export default function CreateStatusReportUpdate() {
  const { isLoading, data, error } = useCachedPromise(
    async () => (await listStatusReports()).filter((report) => report.status !== "resolved"),
    [],
    {
      keepPreviousData: true,
      initialData: [],
    },
  );

  const [impacts, setImpacts] = useState<Record<string, Impact | "">>({});

  const { handleSubmit, itemProps, values } = useForm<FormValues>({
    onSubmit: async (values) => {
      try {
        await addStatusReportUpdate({
          statusReportId: values.statusReportId,
          message: values.message,
          date: values.date,
          status: values.status as StatusReportStatus,
          componentImpacts: impactComponents.flatMap(({ id }) => {
            const impact = impacts[id];
            return impact ? [{ pageComponentId: id, impact }] : [];
          }),
          notify: values.notify,
        });
      } catch (error) {
        showFailureToast(error, { title: "Failed to create status report update" });
        return;
      }
      showToast({ title: "Created", message: "Status report update created" });
    },
    initialValues: { status: "investigating", notify: true },
    validation: {
      message: FormValidation.Required,
      statusReportId: FormValidation.Required,
    },
  });

  const report = data.find((report) => report.id === values.statusReportId) ?? data[0];
  const { isLoading: isLoadingComponents, data: components } = useCachedPromise(
    (ids: string[]) => Promise.all(ids.map(getPageComponent)),
    [report?.pageComponentIds ?? []],
    { initialData: [] },
  );
  // Resolving a report sets its components back to operational
  const impactComponents = values.status === "resolved" ? [] : components;

  if (error && data.length === 0) {
    return <Detail markdown={`Failed to load status reports: ${error.message}`} />;
  }

  if (!isLoading && data.length === 0) {
    return <Detail markdown="No ongoing incident" />;
  }

  return (
    <Form
      isLoading={isLoading || isLoadingComponents}
      actions={
        <ActionPanel>
          <Action.SubmitForm icon={Icon.Plus} title="Create Report" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Status" {...itemProps.status}>
        <Form.Dropdown.Item value="investigating" title="Investigating" />
        <Form.Dropdown.Item value="identified" title="Identified" />
        <Form.Dropdown.Item value="monitoring" title="Monitoring" />
        <Form.Dropdown.Item value="resolved" title="Resolved" />
      </Form.Dropdown>
      <Form.TextArea title="Message" placeholder="We are encountering..." {...itemProps.message} />
      <Form.DatePicker title="Start Date" {...itemProps.date} />
      <Form.Dropdown
        title="Status Report"
        {...itemProps.statusReportId}
        value={report?.id}
        onChange={(id) => {
          if (id !== report?.id) setImpacts({});
          itemProps.statusReportId.onChange?.(id);
        }}
      >
        {data.map((report) => (
          <Form.Dropdown.Item value={report.id} title={report.title} key={report.id} />
        ))}
      </Form.Dropdown>
      {impactComponents.map((component) => (
        <Form.Dropdown
          key={component.id}
          id={`impact-${component.id}`}
          title={`${component.name} Impact`}
          value={impacts[component.id] ?? ""}
          onChange={(impact) => setImpacts((prev) => ({ ...prev, [component.id]: impact as Impact | "" }))}
        >
          <Form.Dropdown.Item value="" title="No change" />
          {Object.entries(impactLabels).map(([value, title]) => (
            <Form.Dropdown.Item value={value} title={title} key={value} />
          ))}
        </Form.Dropdown>
      ))}
      <Form.Checkbox label="Notify subscribers" {...itemProps.notify} />
    </Form>
  );
}
