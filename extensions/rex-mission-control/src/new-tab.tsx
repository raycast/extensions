import { Action, ActionPanel, Form, getPreferenceValues, Icon, List } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { SESSION_ICON, TAB_ICON } from "./lib/icons";
import { reveal } from "./lib/open";
import { useSessions } from "./lib/sessions";
import { copyError, openCommand, RunRexDoctorAction } from "./lib/setup";

// A session's value in the dropdown: its host and its ID
const key = (host: string, id: string) => JSON.stringify([host, id]);

/** Opens a new tab in a chosen session, with the New Tab Command typed into it */
export default function Command() {
  const { command } = getPreferenceValues<Preferences>();
  const { hosts, isLoading, retry } = useSessions();
  const busy = useRef(false);
  const [isOpening, setOpening] = useState(false);
  const sessions = hosts.filter((h) => !h.error).flatMap((h) => h.sessions);
  const { handleSubmit, itemProps, setValue, values } = useForm<{ session: string; command: string }>({
    initialValues: { session: "", command: command?.trim() ?? "" },
    validation: { session: (value) => (value ? undefined : "Choose a session") },
    async onSubmit(values) {
      const [host, id] = JSON.parse(values.session) as [string, string];
      const session = sessions.find((s) => s.host === host && s.id === id);
      if (busy.current) return;
      if (!session) {
        const gone = new Error("It closed or its host stopped answering. Choose another session.");
        await showFailureToast(gone, { title: "Couldn't Find That Session", primaryAction: copyError(gone) });
        return false;
      }
      busy.current = true;
      setOpening(true);
      const where = session.host ? `${session.label} on ${session.host}` : session.label;
      await reveal(`a tab in ${where}`, host, { session_id: id, command: values.command.trim() || undefined });
      busy.current = false;
      setOpening(false);
    },
  });

  // Starts on the first session once they are in
  const first = sessions[0];
  useEffect(() => {
    if (!values.session && first) setValue("session", key(first.host, first.id));
  }, [first?.host, first?.id]);

  const down = hosts.filter((h) => h.error);
  if (!isLoading && sessions.length === 0) {
    const failed = down.find((h) => !h.host) ?? down[0];
    return (
      <List>
        <List.EmptyView
          icon={failed ? Icon.Warning : TAB_ICON}
          title={failed ? "Couldn't List Sessions" : "No Sessions"}
          description={failed?.error ?? "Create a session first, then open tabs in it."}
          actions={
            <ActionPanel>
              {failed && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />}
              {failed && <RunRexDoctorAction />}
              <Action
                title="New Session"
                icon={SESSION_ICON}
                onAction={() => openCommand("new-session", "New Session")}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <Form
      isLoading={isLoading || isOpening}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Open Tab" icon={TAB_ICON} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Session" {...itemProps.session}>
        {hosts
          .filter((h) => !h.error && h.sessions.length > 0)
          .map((h) => (
            <Form.Dropdown.Section key={h.host} title={h.host || "This Mac"}>
              {h.sessions.map((s) => (
                <Form.Dropdown.Item
                  key={key(s.host, s.id)}
                  value={key(s.host, s.id)}
                  title={s.label}
                  icon="new-session.png"
                />
              ))}
            </Form.Dropdown.Section>
          ))}
      </Form.Dropdown>
      {down.length > 0 && (
        <Form.Description
          title="Unavailable"
          text={down.map((h) => `${h.host || "This Mac"}: ${h.error}`).join("\n")}
        />
      )}
      <Form.TextField
        title="Command"
        placeholder="Leave empty for a plain shell"
        info="Typed into the new tab. It starts as your New Tab Command preference."
        {...itemProps.command}
      />
    </Form>
  );
}
