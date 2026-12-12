import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import {
  type ModelOptions,
  type ParameterFields,
  numericParameters,
  PARAMETER_SPECS,
  parseOptions,
} from "../lib/model";

export function ModelOptionsForm({
  options,
  save,
}: {
  options: ModelOptions;
  save: (options: ModelOptions) => boolean | Promise<boolean>;
}) {
  const { pop } = useNavigation();
  async function apply(fields: ParameterFields) {
    try {
      if (await save(parseOptions(fields))) pop();
    } catch (error) {
      await showFailureToast(error, { title: "Invalid model options" });
    }
  }
  return (
    <Form
      navigationTitle="Model Options"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Apply Model Options"
            icon={Icon.CheckCircle}
            onSubmit={apply}
          />
        </ActionPanel>
      }
    >
      {numericParameters.map((key) => (
        <Form.TextField
          key={key}
          id={key}
          title={PARAMETER_SPECS[key].label}
          defaultValue={options.parameters?.[key]?.toString()}
          placeholder={PARAMETER_SPECS[key].placeholder}
        />
      ))}
      <Form.Dropdown
        id="thinking"
        title="DeepSeek Thinking"
        defaultValue={options.parameters?.thinking ?? "default"}
      >
        <Form.Dropdown.Item value="default" title="Provider Default" />
        <Form.Dropdown.Item value="enabled" title="Enabled" />
        <Form.Dropdown.Item value="disabled" title="Disabled" />
      </Form.Dropdown>
      <Form.Checkbox
        id="includeUsage"
        label="Request token usage (stream_options)"
        defaultValue={options.includeUsage ?? true}
      />
      <Form.Separator />
      <Form.Description
        title="Estimated Cost"
        text="Enter optional USD prices per million tokens."
      />
      <Form.TextField
        id="inputPrice"
        title="Input Price"
        defaultValue={options.pricing?.inputPerMillion?.toString()}
        placeholder="USD per million, e.g. 2"
      />
      <Form.TextField
        id="cachedInputPrice"
        title="Cached Input Price"
        defaultValue={options.pricing?.cachedInputPerMillion?.toString()}
        placeholder="USD per million, e.g. 0.5"
      />
      <Form.TextField
        id="outputPrice"
        title="Output Price"
        defaultValue={options.pricing?.outputPerMillion?.toString()}
        placeholder="USD per million, e.g. 4"
      />
    </Form>
  );
}
