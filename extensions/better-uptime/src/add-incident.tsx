import { Action, ActionPanel, Form, Icon, popToRoot, showToast, Toast } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { apiFetch } from "./api";
import { endpoints } from "./constants";
import { getErrorMessage } from "./utils";

interface AddIncidentFormValues {
  summary: string;
  description: string;
  requester_email: string;
}

export default function AddIncidentCommand() {
  const { handleSubmit, itemProps } = useForm<AddIncidentFormValues>({
    async onSubmit(values) {
      const toast = await showToast({ title: "Creating incident...", style: Toast.Style.Animated });

      try {
        await apiFetch(endpoints.incidents, { method: "POST", body: values });

        toast.style = Toast.Style.Success;
        toast.title = "Incident created";

        await popToRoot();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Incident not created";
        toast.message = getErrorMessage(error);
      }
    },
    validation: {
      summary: FormValidation.Required,
      description: FormValidation.Required,
      requester_email: FormValidation.Required,
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Incident" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Summary" placeholder="New users can't sign up" {...itemProps.summary} />
      <Form.TextField title="Description" placeholder="Enter a description" {...itemProps.description} />
      <Form.TextField title="Requester Email" placeholder="john@example.com" {...itemProps.requester_email} />
    </Form>
  );
}
