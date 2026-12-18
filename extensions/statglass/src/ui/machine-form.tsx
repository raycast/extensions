import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { type Target, validateTarget } from "../remote/target";

type Values = { host: string; user: string; port: string; name: string };

// "x" stands in for the host, so each field answers only for itself.
const base = { id: "check", name: "check", host: "x" };
const VALIDATION = {
  host: (v?: string) => validateTarget({ ...base, host: v?.trim() ?? "" }),
  user: (v?: string) => (v?.trim() ? validateTarget({ ...base, user: v.trim() }) : undefined),
  port: (v?: string) => (v?.trim() ? validateTarget({ ...base, port: Number(v.trim()) }) : undefined),
};

/** Adds a machine, or changes one when `initial` is given. */
export function MachineForm({
  title,
  initial,
  onSave,
}: {
  title: string;
  initial?: Target;
  onSave: (t: Target) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: {
      host: initial?.host ?? "",
      user: initial?.user ?? "",
      port: initial?.port ? String(initial.port) : "",
      name: initial?.name ?? "",
    },
    validation: VALIDATION,
    onSubmit: async (v) => {
      const [host, user, port] = [v.host.trim(), v.user.trim(), v.port.trim()];
      await onSave({
        id: initial?.id ?? `added:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
        name: v.name.trim() || host,
        host,
        ...(user && { user }),
        ...(port && { port: Number(port) }),
      });
      pop();
    },
  });

  return (
    <Form
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Machine" icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Host"
        placeholder="box, box.local or 10.20.30.20"
        info="SSH alias, machine name, or IP address"
        {...itemProps.host}
        autoFocus
      />
      <Form.TextField
        title="Username"
        placeholder="From your SSH settings"
        info="Letters, numbers, dots, dashes, and underscores"
        {...itemProps.user}
      />
      <Form.TextField
        title="Port"
        placeholder="From your SSH settings"
        info="Port 1 to 65535, or leave blank for SSH default"
        {...itemProps.port}
      />
      <Form.TextField title="Name" placeholder="Same as the host" {...itemProps.name} />
      <Form.Description text="Statglass signs in with your existing SSH keys. It never asks for a password." />
    </Form>
  );
}
