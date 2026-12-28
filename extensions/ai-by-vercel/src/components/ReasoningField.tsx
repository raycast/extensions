import { Form } from "@raycast/api";
import { commonEfforts, initialEffort, type ModelChoice } from "../catalog";

export function ReasoningField({ models }: { models: ModelChoice[] }) {
  const options = commonEfforts(models);
  if (!options.length) return null;
  return (
    <Form.Dropdown
      key={options.join(",")}
      id="effort"
      title="Reasoning Effort"
      defaultValue={initialEffort(options)}
      storeValue={false}
    >
      {options.map((value) => (
        <Form.Dropdown.Item
          key={value}
          value={value}
          title={value === "xhigh" ? "Extra High" : value[0].toUpperCase() + value.slice(1)}
        />
      ))}
    </Form.Dropdown>
  );
}
