import { Action, ActionPanel, Clipboard, Form, Icon, Toast, open, showToast } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useRef, useState } from "react";

import { dashboardUrl, getClient, showApiErrorToast } from "./lib/raycast";
import {
  HOST_MONITOR_TYPES,
  URL_MONITOR_TYPES,
  UptimelyApiError,
  type CreateMonitorInput,
} from "./lib/uptimely-client";

// The same cadence vocabulary as the dashboard's create wizard.
const INTERVALS: { value: string; title: string }[] = [
  { value: "* * * * *", title: "Every Minute" },
  { value: "*/2 * * * *", title: "Every 2 Minutes" },
  { value: "*/5 * * * *", title: "Every 5 Minutes" },
  { value: "*/10 * * * *", title: "Every 10 Minutes" },
  { value: "*/15 * * * *", title: "Every 15 Minutes" },
  { value: "*/30 * * * *", title: "Every 30 Minutes" },
  { value: "0 * * * *", title: "Every Hour" },
  { value: "0 0 * * *", title: "Every Day" },
];

const DNS_RECORD_TYPES = ["A", "AAAA", "CNAME", "MX", "TXT", "NS"];

type Values = {
  name: string;
  monitorType: string;
  url: string;
  host: string;
  port: string;
  dnsRecordType: string;
  interval: string;
  failureThreshold: string;
  description: string;
};

const isUrlType = (type: string) => (URL_MONITOR_TYPES as readonly string[]).includes(type);
const isHostType = (type: string) => (HOST_MONITOR_TYPES as readonly string[]).includes(type);

function buildCreateInput(values: Values): CreateMonitorInput {
  const input: CreateMonitorInput = {
    name: values.name.trim(),
    monitor_type: values.monitorType,
    monitoring_interval: values.interval,
    failure_threshold: Number(values.failureThreshold),
  };
  if (values.description.trim()) input.description = values.description.trim();
  if (isUrlType(values.monitorType)) input.url = values.url.trim();
  if (isHostType(values.monitorType)) input.host = values.host.trim();
  if (values.monitorType === "Port") input.port = Number(values.port);
  if (values.monitorType === "DNS") input.dns_record_type = values.dnsRecordType;
  return input;
}

export default function CreateMonitor() {
  // Key tied to the request body: an identical retry replays safely, but an edited resubmit
  // (for example after a timeout) gets a fresh key instead of a 422 reused-key error.
  const idem = useRef<{ body: string; key: string }>({ body: "", key: randomUUID() });

  const [submitting, setSubmitting] = useState(false);
  const { handleSubmit, itemProps, values, reset } = useForm<Values>({
    initialValues: {
      monitorType: "Website",
      interval: "*/5 * * * *",
      failureThreshold: "2",
      dnsRecordType: "A",
      url: "https://",
    },
    validation: {
      name: FormValidation.Required,
      url: (value) => {
        if (!isUrlType(values.monitorType)) return;
        try {
          const parsed = new URL(value ?? "");
          if (!/^https?:$/.test(parsed.protocol) || !parsed.hostname) return "Enter an http(s) URL";
        } catch {
          return "Enter a full URL, like https://example.com";
        }
      },
      host: (value) => {
        if (!isHostType(values.monitorType)) return;
        if (!value?.trim()) return "Enter a hostname or IP address";
        if (/^https?:\/\//i.test(value.trim())) return "Enter just the hostname, without https://";
      },
      port: (value) => {
        if (values.monitorType !== "Port") return;
        const port = Number(value);
        if (!Number.isInteger(port) || port < 1 || port > 65535) return "Enter a port between 1 and 65535";
      },
    },
    async onSubmit(formValues) {
      setSubmitting(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Adding monitor" });
      const input = buildCreateInput(formValues);
      const body = JSON.stringify(input);
      // A fresh key only when the body changed, so an identical retry replays and an edited
      // resubmit is not rejected as a reused key.
      if (idem.current.body !== body) idem.current = { body, key: randomUUID() };
      try {
        const created = await getClient().createMonitor(input, idem.current.key);
        const link = dashboardUrl({ monitorId: created.id });
        toast.style = Toast.Style.Success;
        toast.title = `Added ${created.name}`;
        toast.message = "Uptimely starts checking it right away";
        toast.primaryAction = { title: "Open in Uptimely", onAction: () => open(link) };
        toast.secondaryAction = { title: "Copy Link", onAction: () => Clipboard.copy(link) };
        idem.current = { body: "", key: randomUUID() };
        reset({
          name: "",
          url: "https://",
          host: "",
          port: "",
          description: "",
          monitorType: formValues.monitorType,
          interval: formValues.interval,
          failureThreshold: formValues.failureThreshold,
          dnsRecordType: formValues.dnsRecordType,
        });
      } catch (error) {
        await toast.hide();
        // A timeout or dropped connection means the server may still have created it.
        const timedOut =
          error instanceof UptimelyApiError && (error.code === "timeout" || error.code === "network_error");
        await showApiErrorToast(
          error,
          timedOut
            ? "The monitor may have been added. Check Search Monitors before retrying."
            : "Could not add monitor",
        );
      } finally {
        setSubmitting(false);
      }
    },
  });

  return (
    <Form
      isLoading={submitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Monitor" icon={Icon.Plus} onSubmit={handleSubmit} />
          <Action.OpenInBrowser title="Open Uptimely" url={dashboardUrl()} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="Marketing site" {...itemProps.name} />
      <Form.Dropdown title="Type" {...itemProps.monitorType}>
        <Form.Dropdown.Section title="Checked by URL">
          {URL_MONITOR_TYPES.map((type) => (
            <Form.Dropdown.Item key={type} value={type} title={type} />
          ))}
        </Form.Dropdown.Section>
        <Form.Dropdown.Section title="Checked by host">
          {HOST_MONITOR_TYPES.map((type) => (
            <Form.Dropdown.Item key={type} value={type} title={type} />
          ))}
        </Form.Dropdown.Section>
      </Form.Dropdown>
      {isUrlType(values.monitorType) && (
        <Form.TextField title="URL" placeholder="https://example.com" {...itemProps.url} />
      )}
      {isHostType(values.monitorType) && <Form.TextField title="Host" placeholder="example.com" {...itemProps.host} />}
      {values.monitorType === "Port" && <Form.TextField title="Port" placeholder="443" {...itemProps.port} />}
      {values.monitorType === "DNS" && (
        <Form.Dropdown title="Record Type" {...itemProps.dnsRecordType}>
          {DNS_RECORD_TYPES.map((type) => (
            <Form.Dropdown.Item key={type} value={type} title={type} />
          ))}
        </Form.Dropdown>
      )}
      <Form.Separator />
      <Form.Dropdown title="Check" {...itemProps.interval}>
        {INTERVALS.map((interval) => (
          <Form.Dropdown.Item key={interval.value} value={interval.value} title={interval.title} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        title="Alert After"
        info="How many failed checks in a row before Uptimely declares an incident."
        {...itemProps.failureThreshold}
      >
        {["1", "2", "3", "5", "10"].map((n) => (
          <Form.Dropdown.Item key={n} value={n} title={n === "1" ? "1 failed check" : `${n} failed checks`} />
        ))}
      </Form.Dropdown>
      <Form.TextArea title="Description" placeholder="Optional: what this monitor watches" {...itemProps.description} />
      <Form.Description text="Adding monitors through the API needs a key with the monitors:write scope on the Pro plan." />
    </Form>
  );
}
