import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { fillParameters, parameters } from "../lib/commands.ts";

interface Props {
  template: string;
  /** Tells whether the command started. If it did not, the form stays open with its values. */
  onRun: (command: string) => Promise<boolean>;
}

/** Asks for the values of `{name}` parameters before a command runs. */
export function ParameterForm({ template, onRun }: Props) {
  const { pop } = useNavigation();
  const names = parameters(template);
  const { handleSubmit, itemProps, values } = useForm<Record<string, string>>({
    onSubmit: async (filled) => {
      if (await onRun(fillParameters(template, filled))) pop();
    },
    // A blank value could change what a command does, as in `rm -r {folder}/*`.
    validation: Object.fromEntries(
      names.map((name) => [name, (value?: string) => (value?.trim() ? undefined : "Enter a value")]),
    ),
  });
  return (
    <Form
      navigationTitle="Fill in Parameters"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Run Command" icon={Icon.Play} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {names.map((name) => (
        <Form.TextField {...itemProps[name]} key={name} title={name} placeholder={`Value for ${name}`} />
      ))}
      <Form.Description title="Command" text={fillParameters(template, values)} />
    </Form>
  );
}
