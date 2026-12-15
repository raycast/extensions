import { Action, ActionPanel, Clipboard, Form, Icon, open, popToRoot, showToast, Toast } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useState } from "react";

import { buildCreateCheckInput, CHECK_TYPES, PERIODS } from "./lib/format";
import { getClient } from "./lib/raycast";

interface FormValues {
  type: string;
  target: string;
  name: string;
  period: string;
}

export default function CreateCheck() {
  const [isSubmitting, setSubmitting] = useState(false);
  const { handleSubmit, itemProps, values, setValue } = useForm<FormValues>({
    initialValues: { type: "http", period: "00:01:00", target: "", name: "" },
    validation: {
      target: (value) => {
        if (!value?.trim()) return "The target is required";
        try {
          buildCreateCheckInput({ type: values.type, target: value, period: values.period });
        } catch (error) {
          return (error as Error).message;
        }
      },
    },
    async onSubmit(form) {
      setSubmitting(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Creating check…" });
      try {
        const client = getClient();
        const check = await client.createCheck(buildCreateCheckInput(form));
        const url = await client.checkUrl(check);
        toast.style = Toast.Style.Success;
        toast.title = `Created ${check.name}`;
        toast.primaryAction = { title: "Open in SolidPing", onAction: () => open(url) };
        toast.secondaryAction = { title: "Copy URL", onAction: () => Clipboard.copy(url) };
        await popToRoot();
      } catch (error) {
        await toast.hide();
        await showFailureToast(error, { title: "Could not create the check" });
      } finally {
        setSubmitting(false);
      }
    },
  });

  const type = CHECK_TYPES.find((t) => t.value === values.type) ?? CHECK_TYPES[0];

  return (
    <Form
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Check" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        {...itemProps.type}
        title="Type"
        onChange={(value) => {
          itemProps.type.onChange?.(value);
          const option = CHECK_TYPES.find((t) => t.value === value);
          if (option) setValue("period", option.defaultPeriod);
        }}
      >
        {CHECK_TYPES.map((t) => (
          <Form.Dropdown.Item key={t.value} value={t.value} title={t.title} />
        ))}
      </Form.Dropdown>
      <Form.TextField {...itemProps.target} title="Target" placeholder={type.placeholder} />
      <Form.TextField
        {...itemProps.name}
        title="Name"
        placeholder="Optional, derived from the target"
        info="Leave empty to let SolidPing name the check after its target."
      />
      <Form.Dropdown {...itemProps.period} title="Interval">
        {PERIODS.map((p) => (
          <Form.Dropdown.Item key={p.value} value={p.value} title={p.title} />
        ))}
      </Form.Dropdown>
      <Form.Description text="SSL certificate checks need an interval of 1 hour or more, domain expiry checks 6 hours or more." />
    </Form>
  );
}
