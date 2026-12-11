import { Action, ActionPanel, Form, Icon, popToRoot, showToast, Toast } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { apiFetch } from "./api";
import { endpoints } from "./constants";
import { formatDuration } from "./format";
import { getErrorMessage } from "./utils";

interface AddHeartbeatFormValues {
  name: string;
  period: string;
  grace: string;
}

function validateSeconds(value: string | undefined, minimum: number) {
  if (!value?.trim()) return "The item is required";
  if (!/^\d+$/.test(value.trim())) return "Enter a whole number of seconds";
  if (Number(value) < minimum) return `Must be at least ${minimum} seconds`;
  return undefined;
}

// Shows what a number of seconds amounts to, like "3 hours"
function describeSeconds(value: string) {
  return /^\d+$/.test(value.trim()) && Number(value) >= 60 ? formatDuration(Number(value)) : undefined;
}

// `onCreated` is called after the heartbeat is added, when the form was opened from another view
export default function AddHeartbeatCommand({ onCreated }: { onCreated?: () => void }) {
  const { handleSubmit, itemProps, values } = useForm<AddHeartbeatFormValues>({
    async onSubmit(formValues) {
      const toast = await showToast({ title: "Creating heartbeat...", style: Toast.Style.Animated });

      try {
        await apiFetch(endpoints.heartbeats, {
          method: "POST",
          body: {
            name: formValues.name.trim(),
            period: Number(formValues.period),
            grace: Number(formValues.grace),
          },
        });

        toast.style = Toast.Style.Success;
        toast.title = "Heartbeat created";

        if (onCreated) {
          onCreated();
        } else {
          await popToRoot();
        }
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Heartbeat not created";
        toast.message = getErrorMessage(error);
      }
    },
    initialValues: {
      period: "10800",
      grace: "300",
    },
    validation: {
      name: FormValidation.Required,
      period: (value) => validateSeconds(value, 30),
      grace: (value) => validateSeconds(value, 0),
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Heartbeat" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="Daily database backup" {...itemProps.name} />
      <Form.TextField
        title="Period in Seconds"
        info="How often the heartbeat expects a request"
        {...itemProps.period}
      />
      {describeSeconds(values.period) && <Form.Description text={`Every ${describeSeconds(values.period)}`} />}
      <Form.TextField
        title="Grace in Seconds"
        info="How late a request can arrive before it counts as missed"
        {...itemProps.grace}
      />
      {describeSeconds(values.grace) && <Form.Description text={describeSeconds(values.grace) ?? ""} />}
    </Form>
  );
}
