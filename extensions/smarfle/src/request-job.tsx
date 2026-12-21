import { Action, ActionPanel, Form, Icon, open, popToRoot, showToast, Toast } from "@raycast/api";
import { FormValidation, useFetch, useForm } from "@raycast/utils";
import { useState } from "react";
import {
  APP,
  Customer,
  Job,
  ListResponse,
  Service,
  apiPost,
  authHeaders,
  customerName,
  listUrl,
  mapList,
  money,
  parseResponse,
} from "./lib/smarfle";

type Values = { customerId: string; serviceId: string; title: string; date: Date | null; time: string; notes: string };

const TIMES = Array.from({ length: 27 }, (_, i) => {
  const minutes = 7 * 60 + i * 30; // 7:00 AM to 8:00 PM
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  const label = new Date(Date.UTC(2000, 0, 1, Number(hh), Number(mm))).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
  return { value: `${hh}:${mm}`, label };
});

export default function Command() {
  const [customerQuery, setCustomerQuery] = useState("");
  const customers = useFetch(listUrl("/customers", { q: customerQuery.trim() || undefined }), {
    headers: authHeaders(),
    parseResponse,
    mapResult: (r: ListResponse<Customer>) => mapList(r),
    keepPreviousData: true,
    initialData: [] as Customer[],
  });
  const services = useFetch(listUrl("/services", { active: "true" }), {
    headers: authHeaders(),
    parseResponse,
    mapResult: (r: ListResponse<Service>) => mapList(r),
    initialData: [] as Service[],
  });

  // The title last filled in from a service, so a new service replaces it but a typed title is kept.
  const [autoTitle, setAutoTitle] = useState("");
  const { handleSubmit, itemProps, setValue, setValidationError, values } = useForm<Values>({
    async onSubmit(v) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Sending the job request" });
      try {
        const date = v.date
          ? `${v.date.getFullYear()}-${String(v.date.getMonth() + 1).padStart(2, "0")}-${String(v.date.getDate()).padStart(2, "0")}`
          : undefined;
        const job = await apiPost<Job>("/jobs", {
          customer_id: v.customerId,
          title: v.title.trim(),
          ...(v.serviceId ? { service_id: v.serviceId } : {}),
          ...(v.notes.trim() ? { description: v.notes.trim() } : {}),
          ...(date ? { preferred_date: date } : {}),
          ...(date && v.time ? { preferred_time: v.time } : {}),
        });
        toast.style = Toast.Style.Success;
        toast.title = "Job request added";
        toast.message = "Your team gets a notification to confirm a time.";
        toast.primaryAction = { title: "Open in Smarfle", onAction: () => open(`${APP}/jobs/${job.id}`) };
        await popToRoot();
      } catch (e) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not add the job request";
        toast.message = e instanceof Error ? e.message : String(e);
      }
    },
    validation: {
      customerId: (value) => (value ? undefined : "Choose a customer"),
      title: FormValidation.Required,
      // Smarfle keeps a preferred time only with a preferred date, so a time on its own is refused here.
      time: (value?: string): string | undefined =>
        value && !values.date ? "Choose a preferred date first" : undefined,
    },
    initialValues: { customerId: "", serviceId: "", title: "", time: "", notes: "" },
  });

  return (
    <Form
      isLoading={customers.isLoading || services.isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Job Request" icon={Icon.Hammer} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="The request comes in like an online booking: your team gets a notification and confirms a time. Nothing is sent to the customer." />
      <Form.Dropdown
        {...itemProps.customerId}
        title="Customer"
        filtering={false}
        throttle
        onSearchTextChange={setCustomerQuery}
        placeholder="Search customers"
      >
        <Form.Dropdown.Item value="" title="Choose a customer" icon={Icon.Person} />
        {customers.data.map((c) => (
          <Form.Dropdown.Item
            key={c.id}
            value={c.id}
            title={customerName(c)}
            icon={Icon.Person}
            keywords={[c.phone ?? "", c.email ?? ""]}
          />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        {...itemProps.serviceId}
        title="Service"
        onChange={(id) => {
          setValue("serviceId", id);
          const name = services.data.find((x) => x.id === id)?.name ?? "";
          const title = values.title ?? "";
          if (!title.trim() || title === autoTitle) {
            setValue("title", name);
            setAutoTitle(name);
          }
        }}
      >
        <Form.Dropdown.Item value="" title="No specific service" />
        {services.data.map((s) => (
          <Form.Dropdown.Item
            key={s.id}
            value={s.id}
            title={s.price ? `${s.name} · ${money(s.price)}` : s.name || "Service"}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField {...itemProps.title} title="Title" placeholder="What needs doing, like Termite inspection" />
      <Form.DatePicker
        {...itemProps.date}
        title="Preferred Date"
        type={Form.DatePicker.Type.Date}
        onChange={(date) => {
          setValue("date", date);
          if (date) setValidationError("time", undefined);
        }}
      />
      <Form.Dropdown {...itemProps.time} title="Preferred Time">
        <Form.Dropdown.Item value="" title="Any time" />
        {TIMES.map((t) => (
          <Form.Dropdown.Item key={t.value} value={t.value} title={t.label} />
        ))}
      </Form.Dropdown>
      <Form.TextArea
        {...itemProps.notes}
        title="Notes"
        placeholder="Gate code, what the customer said, anything the team should know"
      />
      <Form.Description text="Each request costs $0.003 from your Smarfle usage balance and needs a Read and write API key." />
    </Form>
  );
}
