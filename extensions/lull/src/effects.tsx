import { Action, ActionPanel, Form, Icon, List, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { Slider, Status } from "./lull";
import { RefreshAction, Run } from "./status";

const effects = {
  blur: ["Blur", Icon.Droplets],
  tint: ["Tint", Icon.Swatch],
  "tint-color": ["Tint Color", Icon.EyeDropper],
  grain: ["Grain", Icon.Snowflake],
  transition: ["Transition", Icon.Clock],
  sensitivity: ["Shake Sensitivity", Icon.Gauge],
} as const;

type Effect = Slider | "tint-color";
interface Props {
  effect: Effect;
  status: Status;
  run: Run;
}

function CustomValue({ effect, status, run }: Props) {
  const { pop } = useNavigation();
  const color = effect === "tint-color";
  const [title, icon] = effects[effect];

  const { handleSubmit, itemProps } = useForm<{ value: string }>({
    initialValues: { value: color ? status.tintColor : String(status[effect]) },
    validation: {
      value: (value) => {
        const input = value?.trim() ?? "";
        if (color ? !/^#[0-9a-f]{6}$/i.test(input) : !/^(?:100|[1-9]?\d)$/.test(input)) {
          return color ? "Enter a hex color like #1D2B4F." : "Enter a whole number from 0 to 100.";
        }
      },
    },
    onSubmit: async ({ value }) => {
      if (await run(effect, value.trim())) pop();
    },
  });

  return (
    <Form
      navigationTitle={`Set ${title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={`Set ${title}`} icon={icon} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.value} title={title} placeholder={color ? "#RRGGBB" : "0–100"} />
    </Form>
  );
}

const colors = { Midnight: "#1D2B4F", Charcoal: "#252529", Indigo: "#4B4491", Forest: "#235347", Amber: "#DB9144" };
const levels = [0, 10, 25, 50, 75, 100].map((value) => [`${value}%`, String(value)]);

export function EffectItem(props: Props & { refresh: () => void }) {
  const { effect, status, run } = props;
  const [title, icon] = effects[effect];
  const color = effect === "tint-color";
  const presets = color ? Object.entries(colors) : levels;
  return (
    <List.Item
      title={title}
      icon={color ? { source: Icon.CircleFilled, tintColor: status.tintColor } : icon}
      accessories={[{ text: color ? status.tintColor : `${status[effect]}%` }]}
      actions={
        <ActionPanel>
          <ActionPanel.Submenu title={`Set ${title}…`} icon={icon}>
            {presets.map(([label, value]) => (
              <Action
                key={value}
                title={label}
                icon={color ? { source: Icon.CircleFilled, tintColor: value } : icon}
                onAction={async () => {
                  await run(effect, value);
                }}
              />
            ))}
            <Action.Push title="Custom Value" icon={Icon.Pencil} target={<CustomValue {...props} />} />
          </ActionPanel.Submenu>
          <RefreshAction refresh={props.refresh} />
        </ActionPanel>
      }
    />
  );
}
