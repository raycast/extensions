import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useState } from "react";
import { type Target, validateTarget } from "../remote/target";

type Field = "host" | "user" | "port";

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
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});

  const submit = async (v: { name: string; host: string; user: string; port: string }) => {
    const [host, user, port] = [v.host.trim(), v.user.trim(), v.port.trim()];
    const base = { id: "check", name: "check", host };
    const found: Partial<Record<Field, string>> = {
      host: validateTarget(base),
      // "x" stands in for the host, so each field answers only for itself.
      user: user ? validateTarget({ ...base, host: "x", user }) : undefined,
      port: port ? validateTarget({ ...base, host: "x", port: Number(port) }) : undefined,
    };
    setErrors(found);
    if (found.host || found.user || found.port) return;
    await onSave({
      id: initial?.id ?? `added:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
      name: v.name.trim() || host,
      host,
      ...(user && { user }),
      ...(port && { port: Number(port) }),
    });
    pop();
  };
  const clear = (field: Field) => () => setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));

  return (
    <Form
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Machine" icon={Icon.Check} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="host"
        title="Host"
        placeholder="box, box.local or 10.20.30.20"
        info="SSH alias, machine name, or IP address"
        defaultValue={initial?.host}
        error={errors.host}
        onChange={clear("host")}
        autoFocus
      />
      <Form.TextField
        id="user"
        title="Username"
        placeholder="From your SSH settings"
        info="Letters, numbers, dots, dashes, and underscores"
        defaultValue={initial?.user}
        error={errors.user}
        onChange={clear("user")}
      />
      <Form.TextField
        id="port"
        title="Port"
        placeholder="From your SSH settings"
        info="Port 1 to 65535, or leave blank for SSH default"
        defaultValue={initial?.port ? String(initial.port) : undefined}
        error={errors.port}
        onChange={clear("port")}
      />
      <Form.TextField id="name" title="Name" placeholder="Same as the host" defaultValue={initial?.name} />
      <Form.Description text="Statglass signs in with your existing SSH keys. It never asks for a password." />
    </Form>
  );
}
