import { Action, ActionPanel, Form, Icon, showToast } from "@raycast/api";
import { useState } from "react";
import { FormValidation, showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
import { createStatusReport, listPageComponents, listStatusPages } from "./api/client";
import { Impact, impactLabels, StatusReportStatus } from "./api/schema";

type FormValues = {
  title: string;
  message: string;
  date: Date | null;
  status: string;
  pageId: string;
  pageComponentIds: string[];
  notify: boolean;
};

export default function CreateStatusReport() {
  const { isLoading, data } = useCachedPromise(listStatusPages, [], {
    keepPreviousData: true,
    initialData: [],
  });

  const [impacts, setImpacts] = useState<Record<string, Impact>>({});
  const impactOf = (componentId: string) => impacts[componentId] ?? "degraded_performance";

  const { handleSubmit, itemProps, setValue, values } = useForm<FormValues>({
    onSubmit: async (values) => {
      try {
        await createStatusReport({
          title: values.title,
          message: values.message,
          date: values.date,
          status: values.status as StatusReportStatus,
          pageId: values.pageId,
          componentImpacts: values.pageComponentIds.map((id) => ({ pageComponentId: id, impact: impactOf(id) })),
          notify: values.notify,
        });
      } catch (error) {
        showFailureToast(error, { title: "Failed to create status report" });
        return;
      }
      showToast({ title: "Created", message: "Status report created" });
    },
    initialValues: { status: "investigating", pageComponentIds: [], notify: true },
    validation: {
      title: FormValidation.Required,
      message: FormValidation.Required,
      pageId: FormValidation.Required,
    },
  });

  const pageId = values.pageId || data[0]?.id;
  const { isLoading: isLoadingComponents, data: components } = useCachedPromise(listPageComponents, [pageId], {
    execute: !!pageId,
    initialData: [],
  });

  return (
    <Form
      isLoading={isLoading || isLoadingComponents}
      actions={
        <ActionPanel>
          <Action.SubmitForm icon={Icon.Plus} title="Create Report" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Title" placeholder="Downtime..." {...itemProps.title} />
      <Form.TextArea title="Message" placeholder="We are encountering..." {...itemProps.message} />
      <Form.DatePicker title="Start Date" {...itemProps.date} />
      <Form.Dropdown title="Status" {...itemProps.status}>
        <Form.Dropdown.Item value="investigating" title="Investigating" />
        <Form.Dropdown.Item value="identified" title="Identified" />
        <Form.Dropdown.Item value="monitoring" title="Monitoring" />
        <Form.Dropdown.Item value="resolved" title="Resolved" />
      </Form.Dropdown>
      <Form.Dropdown
        title="Page"
        {...itemProps.pageId}
        value={pageId}
        onChange={(id) => {
          if (id === pageId) return;
          setValue("pageId", id);
          setValue("pageComponentIds", []);
        }}
      >
        {data.map((page) => (
          <Form.Dropdown.Item value={page.id} title={page.title} key={page.id} />
        ))}
      </Form.Dropdown>
      <Form.TagPicker title="Affected Components" placeholder="Optional" {...itemProps.pageComponentIds}>
        {components.map((component) => (
          <Form.TagPicker.Item value={component.id} title={component.name} key={component.id} />
        ))}
      </Form.TagPicker>
      {components
        .filter((component) => values.pageComponentIds.includes(component.id))
        .map((component) => (
          <Form.Dropdown
            key={component.id}
            id={`impact-${component.id}`}
            title={`${component.name} Impact`}
            value={impactOf(component.id)}
            onChange={(impact) => setImpacts((prev) => ({ ...prev, [component.id]: impact as Impact }))}
          >
            {Object.entries(impactLabels).map(([value, title]) => (
              <Form.Dropdown.Item value={value} title={title} key={value} />
            ))}
          </Form.Dropdown>
        ))}
      <Form.Checkbox label="Notify subscribers" {...itemProps.notify} />
    </Form>
  );
}
