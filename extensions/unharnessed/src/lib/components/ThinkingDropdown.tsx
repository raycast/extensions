import { Form } from "@raycast/api";
import { THINKING_LEVELS } from "@/lib/preferences";

type Props = Omit<Form.Dropdown.Props, "children" | "title">;

const LABELS: Record<string, string> = {
  off: "Off",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra High",
  max: "Max",
};

export function ThinkingDropdown(props: Props) {
  return (
    <Form.Dropdown {...props} title="Reasoning Effort">
      <Form.Dropdown.Item value="default" title="Unharnessed Default" />
      {THINKING_LEVELS.map((level) => (
        <Form.Dropdown.Item key={level} value={level} title={LABELS[level]} />
      ))}
    </Form.Dropdown>
  );
}
