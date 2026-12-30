import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useState } from "react";
import { fillParameters, parameters } from "../lib/commands.ts";

interface Props {
  template: string;
  /** Tells whether the command started. If it did not, the form stays open with its values. */
  onRun: (command: string) => Promise<boolean>;
}

/** Asks for the values of `{name}` parameters before a command runs. */
export function ParameterForm({ template, onRun }: Props) {
  const { pop } = useNavigation();
  const [values, setValues] = useState<Record<string, string>>({});
  return (
    <Form
      navigationTitle="Fill in Parameters"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Run Command"
            icon={Icon.Play}
            onSubmit={async () => {
              if (await onRun(fillParameters(template, values))) pop();
            }}
          />
        </ActionPanel>
      }
    >
      {parameters(template).map((name) => (
        <Form.TextField
          key={name}
          id={name}
          title={name}
          placeholder={`Value for ${name}`}
          value={values[name] ?? ""}
          onChange={(value) => setValues((current) => ({ ...current, [name]: value }))}
        />
      ))}
      <Form.Description title="Command" text={fillParameters(template, values)} />
    </Form>
  );
}
