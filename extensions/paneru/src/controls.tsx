import { Action, ActionPanel, Form, Icon, List } from "@raycast/api";
import { useRef, useState } from "react";
import { actions, commandArgs, Control } from "./lib/actions";
import { executeAction, runControl } from "./lib/paneru";

function TargetForm({ action }: { action: Control }) {
  const [error, setError] = useState<string>();
  const busy = useRef(false);
  return (
    <Form
      navigationTitle={action.title}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Run Control"
            onSubmit={async (values: { target: string }) => {
              if (busy.current) return;
              try {
                const args = commandArgs(action, values.target);
                busy.current = true;
                await executeAction(args);
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
              } finally {
                busy.current = false;
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text={action.description} />
      <Form.TextField
        id="target"
        title={action.parameter}
        placeholder={action.parameter}
        error={error}
        onChange={() => setError(undefined)}
      />
    </Form>
  );
}

export default function Command() {
  const busy = useRef(false);
  return (
    <List searchBarPlaceholder="Search Paneru bindings or controls…">
      {["Window Commands", "Virtual Workspaces", "Native macOS Desktops"].map(
        (group) => (
          <List.Section key={group} title={group}>
            {actions
              .filter((a) => a.group === group)
              .map((action) => (
                <List.Item
                  key={action.id}
                  title={action.title}
                  subtitle={action.binding}
                  icon={Icon.AppWindow}
                  keywords={[
                    action.binding,
                    action.description,
                    ...action.args,
                  ]}
                  actions={
                    <ActionPanel>
                      {action.parameter ? (
                        <Action.Push
                          title="Enter Target"
                          target={<TargetForm action={action} />}
                        />
                      ) : (
                        <Action
                          title="Run Control"
                          onAction={async () => {
                            if (busy.current) return;
                            busy.current = true;
                            try {
                              await runControl(action.id);
                            } finally {
                              busy.current = false;
                            }
                          }}
                        />
                      )}
                      <Action.CopyToClipboard
                        title="Copy Binding Name"
                        content={action.binding}
                      />
                      <Action.OpenInBrowser
                        title="Open Configuration Reference"
                        url="https://github.com/karinushka/paneru/blob/main/CONFIGURATION.md"
                      />
                    </ActionPanel>
                  }
                />
              ))}
          </List.Section>
        ),
      )}
    </List>
  );
}
