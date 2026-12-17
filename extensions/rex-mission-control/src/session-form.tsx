import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import { Session } from "./lib/model";
import { reveal } from "./lib/open";
import { call } from "./lib/rex";

type Props = { session?: Session; host?: string; hosts: string[]; atRoot?: boolean; loadingHosts?: boolean };

// Rex refuses a longer label, and names a session itself when given none
const MAX = 128;

/** Renames the session, or without one creates a session on the chosen host and opens it */
export function SessionForm({ session, host = "", hosts, atRoot, loadingHosts }: Props) {
  const { pop } = useNavigation();
  const busy = useRef(false);
  const [isLoading, setLoading] = useState(false);
  const { handleSubmit, itemProps, reset } = useForm<{ name: string; host: string }>({
    initialValues: { name: session?.label ?? "", host },
    validation: {
      name: (name) => {
        const label = name?.trim() ?? "";
        if (!label && session) return "A session needs a name";
        if ([...label].length > MAX) return `At most ${MAX} characters`;
      },
    },
    async onSubmit(values) {
      if (busy.current) return;
      busy.current = true;
      const label = values.name.trim();
      setLoading(true);
      if (!session) {
        // The form stays open with what was typed until the session exists
        // As its own command there is nothing to go back to, so the form empties for another session
        const done = atRoot ? () => reset({ name: "", host: values.host }) : pop;
        const created = await reveal(label || "a new session", values.host, { label: label || undefined }, done);
        if (!created || atRoot) {
          busy.current = false;
          setLoading(false);
        }
        return;
      }
      try {
        await call(session.host, session.id, "session.set_label", { label });
        pop();
      } catch (error) {
        busy.current = false;
        setLoading(false);
        await showFailureToast(error, { title: "Couldn't Rename the Session" });
      }
    },
  });

  return (
    <Form
      isLoading={isLoading || loadingHosts}
      // At the root Raycast shows the command's own title
      navigationTitle={atRoot ? undefined : session ? `Rename ${session.label}` : "New Session"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={session ? "Rename Session" : "Create Session"}
            icon={session ? Icon.Pencil : Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Name"
        placeholder={session ? "Session name" : "Leave empty and Rex picks a name"}
        {...itemProps.name}
      />
      {!session && hosts.length > 0 && (
        <Form.Dropdown title="Host" {...itemProps.host}>
          <Form.Dropdown.Item title="This Mac" value="" icon={Icon.Monitor} />
          {hosts.map((label) => (
            <Form.Dropdown.Item key={label} title={label} value={label} icon={Icon.Network} />
          ))}
        </Form.Dropdown>
      )}
    </Form>
  );
}
