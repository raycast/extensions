import { Action, ActionPanel, Form, Icon, LaunchProps, popToRoot, showToast, Toast } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useRef } from "react";
import { apiFetch } from "./api";
import { checkFrequencies, endpoints, hostTimeouts, httpTimeouts, monitorTypes, regions } from "./constants";
import { formatDuration } from "./format";
import { useMonitorGroups } from "./hooks";
import {
  allRegions,
  buildMonitorPayload,
  defaultPorts,
  hasDefaultPorts,
  isHttpType,
  MonitorFormValues,
  needsKeyword,
  needsPort,
  needsStatusCodes,
  usesRequestBody,
  validateKeyword,
  validatePort,
  validateRequestBody,
  validateStatusCodes,
  validateUrl,
} from "./monitor-payload";
import { getErrorMessage } from "./utils";

const defaultValues: MonitorFormValues = {
  monitor_type: "status",
  url: "",
  pronounceable_name: "",
  required_keyword: "",
  expected_status_codes: "",
  port: "",
  request_body: "",
  check_frequency: "180",
  http_timeout: "30",
  host_timeout: "5000",
  regions: allRegions,
  monitor_group_id: "",
  email: true,
  sms: false,
  call: false,
  push: false,
};

type AddMonitorProps = Partial<LaunchProps<{ draftValues: MonitorFormValues }>> & {
  // Fills in the form, for example with the URL of a browser tab
  initialValues?: Partial<MonitorFormValues>;
  // A note shown at the top of the form
  description?: string;
  // Called after the monitor is added, when the form was opened from another view
  onCreated?: () => void;
};

export default function AddMonitorCommand({ initialValues, description, onCreated, ...launchProps }: AddMonitorProps) {
  const { data: groups = [] } = useMonitorGroups();

  // The validation of a field depends on other fields, so it reads the latest values from here
  const latestValues = useRef<MonitorFormValues>(defaultValues);

  const { handleSubmit, itemProps, values } = useForm<MonitorFormValues>({
    async onSubmit(formValues) {
      const toast = await showToast({ title: "Creating monitor...", style: Toast.Style.Animated });

      try {
        await apiFetch(endpoints.monitors, { method: "POST", body: buildMonitorPayload(formValues) });

        toast.style = Toast.Style.Success;
        toast.title = "Monitor created";

        if (onCreated) {
          onCreated();
        } else {
          await popToRoot();
        }
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Monitor not created";
        toast.message = getErrorMessage(error);
      }
    },
    initialValues: { ...defaultValues, ...initialValues, ...launchProps.draftValues },
    validation: {
      url: (value) => validateUrl(value, latestValues.current.monitor_type),
      required_keyword: (value) => validateKeyword(value, latestValues.current.monitor_type),
      expected_status_codes: (value) => validateStatusCodes(value, latestValues.current.monitor_type),
      port: (value) => validatePort(value, latestValues.current.monitor_type),
      request_body: (value) => validateRequestBody(value, latestValues.current.monitor_type),
      http_timeout: (value) =>
        isHttpType(latestValues.current.monitor_type) && Number(value) > Number(latestValues.current.check_frequency)
          ? "Can't be longer than the check frequency"
          : undefined,
    },
  });

  latestValues.current = values;

  const type = values.monitor_type;
  const isHttp = isHttpType(type);
  const selectedType = monitorTypes.find(({ value }) => value === type);

  return (
    <Form
      // Drafts are only available when the form is the command itself
      enableDrafts={!!launchProps.launchType}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Monitor" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {description && <Form.Description text={description} />}

      <Form.Dropdown title="Monitor Type" info={selectedType?.description} {...itemProps.monitor_type}>
        <Form.Dropdown.Section title="Website">
          {monitorTypes
            .filter(({ value }) => isHttpType(value))
            .map(({ value, title }) => (
              <Form.Dropdown.Item key={value} value={value} title={title} />
            ))}
        </Form.Dropdown.Section>
        <Form.Dropdown.Section title="Server">
          {monitorTypes
            .filter(({ value }) => !isHttpType(value))
            .map(({ value, title }) => (
              <Form.Dropdown.Item key={value} value={value} title={title} />
            ))}
        </Form.Dropdown.Section>
      </Form.Dropdown>
      <Form.TextField
        title={isHttp ? "URL" : "Host"}
        placeholder={isHttp ? "https://raycast.com" : "raycast.com"}
        info={isHttp ? undefined : "A domain or IP address, without https://"}
        {...itemProps.url}
      />
      {needsStatusCodes(type) && (
        <Form.TextField
          title="Expected Status Codes"
          placeholder="200, 201"
          info="The status codes that count as up, separated by commas"
          {...itemProps.expected_status_codes}
        />
      )}
      {needsPort(type) && (
        <Form.TextField
          title="Port"
          placeholder={defaultPorts[type] ?? "443"}
          info={
            hasDefaultPorts(type)
              ? `Separate several ports with commas. Leave empty to check ${defaultPorts[type].split(",").join(", ")}.`
              : undefined
          }
          {...itemProps.port}
        />
      )}
      {usesRequestBody(type) && (
        <Form.TextField
          title={type === "dns" ? "Domain to Query" : "Content to Send"}
          placeholder={type === "dns" ? "raycast.com" : "ping"}
          {...itemProps.request_body}
        />
      )}
      {needsKeyword(type) && (
        <Form.TextField
          title={type === "udp" ? "Expected Answer" : "Keyword"}
          placeholder={type === "udp" ? "pong" : "Welcome"}
          info={
            type === "keyword_absence"
              ? "The monitor is down while the page contains this"
              : type === "udp"
                ? "The monitor is up while the answer contains this"
                : "The monitor is up while the page contains this"
          }
          {...itemProps.required_keyword}
        />
      )}
      <Form.TextField
        title="Name"
        placeholder="Raycast Website"
        info="How the monitor shows up in Better Stack and in alerts. Defaults to the URL."
        {...itemProps.pronounceable_name}
      />
      {groups.length > 0 && (
        <Form.Dropdown title="Group" {...itemProps.monitor_group_id}>
          <Form.Dropdown.Item value="" title="No Group" />
          {groups.map((group) => (
            <Form.Dropdown.Item key={group.id} value={String(group.id)} title={group.attributes.name} />
          ))}
        </Form.Dropdown>
      )}

      <Form.Separator />

      <Form.Dropdown title="Check Every" {...itemProps.check_frequency}>
        {checkFrequencies.map((seconds) => (
          <Form.Dropdown.Item key={seconds} value={String(seconds)} title={formatDuration(seconds)} />
        ))}
      </Form.Dropdown>
      {isHttp ? (
        <Form.Dropdown title="Request Timeout" {...itemProps.http_timeout}>
          {httpTimeouts.map((seconds) => (
            <Form.Dropdown.Item key={seconds} value={String(seconds)} title={formatDuration(seconds)} />
          ))}
        </Form.Dropdown>
      ) : (
        <Form.Dropdown title="Request Timeout" {...itemProps.host_timeout}>
          {hostTimeouts.map((milliseconds) => (
            <Form.Dropdown.Item
              key={milliseconds}
              value={String(milliseconds)}
              title={`${milliseconds / 1000} second${milliseconds === 1000 ? "" : "s"}`}
            />
          ))}
        </Form.Dropdown>
      )}
      <Form.TagPicker title="Regions" info="Leave empty to check from all regions" {...itemProps.regions}>
        {regions.map(({ value, title }) => (
          <Form.TagPicker.Item key={value} value={value} title={title} />
        ))}
      </Form.TagPicker>

      <Form.Separator />

      <Form.Checkbox title="Alert By" label="Email" {...itemProps.email} />
      <Form.Checkbox label="Push Notification" {...itemProps.push} />
      <Form.Checkbox label="SMS" {...itemProps.sms} />
      <Form.Checkbox label="Call" {...itemProps.call} />
    </Form>
  );
}
