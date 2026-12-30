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

const DEFAULT_LABEL = "Unharnessed Default";

/** The label of a reasoning effort level; no level means Unharnessed's own default. */
export function thinkingLabel(level?: string): string {
  return level ? (LABELS[level] ?? level) : DEFAULT_LABEL;
}

export function ThinkingDropdown(props: Props) {
  return (
    <Form.Dropdown {...props} title="Reasoning Effort">
      <Form.Dropdown.Item value="default" title={DEFAULT_LABEL} />
      {THINKING_LEVELS.map((level) => (
        <Form.Dropdown.Item key={level} value={level} title={thinkingLabel(level)} />
      ))}
    </Form.Dropdown>
  );
}
