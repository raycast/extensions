import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useState } from "react";
import { fillParameters, parameters } from "../lib/commands.ts";

/** Asks for the values of `{name}` parameters before a command runs. */
export function ParameterForm({ template, onRun }: { template: string; onRun: (command: string) => void }) {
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
            onSubmit={() => {
              pop();
              onRun(fillParameters(template, values));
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
