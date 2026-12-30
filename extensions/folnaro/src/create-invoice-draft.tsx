import {
  Action,
  ActionPanel,
  Form,
  Icon,
  LaunchProps,
  List,
  PopToRootType,
  Toast,
  showHUD,
  showToast,
} from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import type { FolnaroApi } from "./lib/folnaro";
import { TAX_RATES, UNITS, buildLines, lineDefaults, lineValidation, type LineState } from "./lib/draft";
import { isoDay } from "./lib/format";
import { LoadErrorView, LockedView } from "./lib/load-error";
import { t, type StringKey } from "./lib/text";
import { openFolnaro, showError, useFolnaro } from "./lib/raycast";
import { recordLink } from "./lib/search";
import { workableProjects } from "./lib/timer";
import type { Customer, Project } from "./lib/types";

interface LaunchContext {
  customerId?: string;
}

async function load(api: FolnaroApi): Promise<{ canCreate: boolean; customers: Customer[]; projects: Project[] }> {
  const [allowed, customers, projects] = await Promise.all([
    api.allowedTools(),
    api.customers({ limit: 500 }),
    api.projects(),
  ]);
  return {
    canCreate: allowed.has("documents_create_draft"),
    customers: customers.filter((customer) => !customer.is_archived),
    projects: workableProjects(projects),
  };
}

export default function CreateInvoiceDraft(props: LaunchProps<{ launchContext?: LaunchContext }>) {
  const api = useFolnaro();
  const { data, error, isLoading, revalidate } = usePromise(() => load(api), [], {
    // The view itself says what went wrong (LoadErrorView), so there is no toast.
    onError: () => undefined,
  });
  const [lines, setLines] = useState<LineState[]>([{ key: 0 }]);
  const findCustomer = (id: unknown) => data?.customers.find((item) => item.id === id);

  // The line items come and go, so the field names are not known up front (`title-0`, `title-1`, …).
  const { handleSubmit, itemProps, setValue, setValidationError, values } = useForm<Form.Values>({
    initialValues: {
      customer: props.launchContext?.customerId ?? "",
      project: "",
      title: "",
      serviceStart: null,
      serviceEnd: null,
      ...lineDefaults(0),
    },
    validation: {
      customer: (value) => (findCustomer(value) ? undefined : t("draft.validation.customer")),
      ...lineValidation(lines),
    },
    onSubmit: submit,
  });

  // Leaving the preselected customer before the list has loaded marks it as missing; take that back.
  useEffect(() => {
    if (findCustomer(values.customer)) setValidationError("customer", undefined);
  }, [data]);

  const addLine = () => {
    const key = (lines.at(-1)?.key ?? 0) + 1;
    // The key may have belonged to a removed line; the new one starts clean.
    for (const [id, value] of Object.entries(lineDefaults(key))) {
      setValue(id, value);
      setValidationError(id, undefined);
    }
    setLines([...lines, { key }]);
  };

  if (error) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder={t("error.placeholder")}>
        <LoadErrorView api={api} error={error} onRetry={revalidate} />
      </List>
    );
  }

  if (data && !data.canCreate) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder={t("error.placeholder")}>
        <LockedView title={t("draft.locked.title")} description={t("draft.locked.description")} onRetry={revalidate} />
      </List>
    );
  }

  const projects = (data?.projects ?? []).filter((project) => project.customer_id === values.customer);

  async function submit(values: Form.Values) {
    const customer = findCustomer(values.customer);
    const built = buildLines(values, lines);
    if (!customer || !built.lines) return;

    const toast = await showToast({ style: Toast.Style.Animated, title: t("draft.creating") });
    try {
      const start = values.serviceStart instanceof Date ? isoDay(values.serviceStart) : undefined;
      const end = values.serviceEnd instanceof Date ? isoDay(values.serviceEnd) : undefined;
      const projectId = String(values.project || "") || undefined;
      const document = await api.createDraft({
        kind: "invoice",
        customer_id: customer.id,
        project_id: projectId,
        title: String(values.title ?? "").trim() || undefined,
        service_date_start: start,
        service_date_end: end ?? start,
        lines: built.lines.map((line) => ({ ...line, project_id: projectId })),
      });
      await toast.hide();
      await openFolnaro(recordLink("document", document.id)).catch(() => undefined);
      await showHUD(t("draft.created", { customer: customer.display_name }), {
        popToRootType: PopToRootType.Immediate,
      });
    } catch (error) {
      await toast.hide();
      await showError(error);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={t("draft.submit")} icon={Icon.NewDocument} onSubmit={handleSubmit} />
          <Action
            title={t("draft.addLine")}
            icon={Icon.Plus}
            shortcut={{ modifiers: ["cmd"], key: "l" }}
            onAction={addLine}
          />
          {lines.length > 1 ? (
            <Action
              title={t("draft.removeLine")}
              icon={Icon.Minus}
              shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
              onAction={() => setLines((current) => current.slice(0, -1))}
            />
          ) : null}
        </ActionPanel>
      }
    >
      <Form.Description text={t("draft.info")} />
      <Form.Dropdown
        {...itemProps.customer}
        title={t("draft.customer")}
        placeholder={t("draft.customerPlaceholder")}
        onChange={(value) => {
          itemProps.customer.onChange?.(value);
          // A project belongs to one customer.
          if (value !== values.customer) setValue("project", "");
        }}
        filtering
      >
        <Form.Dropdown.Item value="" title={t("draft.customerPlaceholder")} />
        {(data?.customers ?? []).map((customer) => (
          <Form.Dropdown.Item
            key={customer.id}
            value={customer.id}
            title={customer.display_name}
            keywords={[customer.number]}
          />
        ))}
      </Form.Dropdown>
      {projects.length ? (
        <Form.Dropdown {...itemProps.project} title={t("draft.project")}>
          <Form.Dropdown.Item value="" title={t("search.noProject")} />
          {projects.map((project) => (
            <Form.Dropdown.Item key={project.id} value={project.id} title={project.name} />
          ))}
        </Form.Dropdown>
      ) : null}
      <Form.TextField {...itemProps.title} title={t("draft.title")} placeholder={t("draft.titlePlaceholder")} />
      <Form.DatePicker {...itemProps.serviceStart} title={t("draft.serviceStart")} type={Form.DatePicker.Type.Date} />
      <Form.DatePicker {...itemProps.serviceEnd} title={t("draft.serviceEnd")} type={Form.DatePicker.Type.Date} />
      {lines.map(({ key }, index) => (
        <LineFields key={key} lineKey={key} index={index} itemProps={itemProps} />
      ))}
    </Form>
  );
}

function LineFields(props: {
  lineKey: number;
  index: number;
  itemProps: ReturnType<typeof useForm<Form.Values>>["itemProps"];
}) {
  const { lineKey: key, itemProps } = props;
  return (
    <>
      <Form.Separator />
      <Form.Description text={t("draft.line", { index: props.index + 1 })} />
      <Form.TextField
        {...itemProps[`title-${key}`]}
        title={t("draft.lineTitle")}
        placeholder={t("draft.lineTitlePlaceholder")}
      />
      <Form.TextField {...itemProps[`quantity-${key}`]} title={t("draft.quantity")} placeholder="1" />
      <Form.Dropdown {...itemProps[`unit-${key}`]} title={t("draft.unit")}>
        {UNITS.map((unit) => (
          <Form.Dropdown.Item key={unit} value={unit} title={t(`unit.${unit}` as StringKey)} />
        ))}
      </Form.Dropdown>
      <Form.TextField
        {...itemProps[`price-${key}`]}
        title={t("draft.unitPrice")}
        placeholder={t("draft.unitPricePlaceholder")}
      />
      <Form.Dropdown {...itemProps[`tax-${key}`]} title={t("draft.taxRate")}>
        {TAX_RATES.map((rate) => (
          <Form.Dropdown.Item key={rate} value={rate} title={`${rate} %`} />
        ))}
      </Form.Dropdown>
    </>
  );
}
