import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { parseColor } from "../lib/color";
import { pickAgain } from "../lib/launch";
import PaletteGenerator from "./PaletteGenerator";

type Values = { color: string; name: string };

type Props = {
  color?: string;
  name?: string;
  /** Called instead of opening a new palette (when the form was pushed from a palette). */
  onSubmit?: (values: Values) => void;
  navigationTitle?: string;
};

export default function GeneratorForm(props: Props) {
  const { push, pop } = useNavigation();
  const { handleSubmit, itemProps, values } = useForm<Values>({
    initialValues: { color: props.color ?? "", name: props.name ?? "brand" },
    validation: {
      color: (value) => {
        if (!value?.trim()) return "Enter a color.";
        return parseColor(value) ? undefined : "Not a color. Try #2563eb.";
      },
    },
    onSubmit: (submitted) => {
      const next = { color: submitted.color.trim(), name: submitted.name };
      if (props.onSubmit) {
        props.onSubmit(next);
        pop();
      } else {
        push(<PaletteGenerator color={next.color} name={next.name} />);
      }
    },
  });

  return (
    <Form
      navigationTitle={props.navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Generate Palette" icon={Icon.Swatch} onSubmit={handleSubmit} />
          <Action
            title="Pick Base Color"
            icon={Icon.EyeDropper}
            shortcut={{ modifiers: ["cmd"], key: "f" }}
            onAction={() =>
              pickAgain("foreground", { foreground: values.color }, "palette").catch((error) => showFailureToast(error))
            }
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Press ⌘F to pick the base color from the screen." />
      <Form.TextField {...itemProps.color} title="Base Color" placeholder="#2563eb" />
      <Form.TextField
        {...itemProps.name}
        title="Name"
        placeholder="brand"
        info="Used in the copied code, for example --color-brand-500."
      />
    </Form>
  );
}
