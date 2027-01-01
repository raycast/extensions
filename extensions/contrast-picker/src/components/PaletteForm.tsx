import { Action, ActionPanel, Form, Icon, Keyboard, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { pickForMatrix } from "../lib/launch";
import { MAX_COLORS } from "../lib/matrix";
import { colorsFromText } from "../lib/palette-text";
import PaletteMatrix from "./PaletteMatrix";

type Props = {
  colors: string[];
  /** Called instead of opening a new matrix (when the form was pushed from a matrix). */
  onSubmit?: (colors: string[]) => void;
  navigationTitle?: string;
};

export default function PaletteForm(props: Props) {
  const { push, pop } = useNavigation();
  const { handleSubmit, itemProps, values } = useForm<{ colors: string }>({
    initialValues: { colors: props.colors.join("\n") },
    validation: {
      colors: (value) => {
        const count = colorsFromText(value ?? "").length;
        if (count < 2) return "Enter at least two colors.";
        return undefined;
      },
    },
    onSubmit: ({ colors }) => {
      const list = colorsFromText(colors);
      if (props.onSubmit) {
        props.onSubmit(list);
        pop();
      } else {
        push(<PaletteMatrix colors={list} />);
      }
    },
  });

  return (
    <Form
      navigationTitle={props.navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Show Matrix" icon={Icon.AppWindowGrid3x3} onSubmit={handleSubmit} />
          <Action
            title="Pick Color from Screen"
            icon={Icon.EyeDropper}
            shortcut={Keyboard.Shortcut.Common.New}
            onAction={() => pickForMatrix(colorsFromText(values.colors)).catch((error) => showFailureToast(error))}
          />
          <Action
            title="Pick Colors Until Escape"
            icon={Icon.EyeDropper}
            shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
            onAction={() =>
              pickForMatrix(colorsFromText(values.colors), true).catch((error) => showFailureToast(error))
            }
          />
        </ActionPanel>
      }
    >
      <Form.Description text={`Enter 2 to ${MAX_COLORS} colors, or press ⌘N to pick one from the screen.`} />
      <Form.TextArea
        {...itemProps.colors}
        title="Colors"
        placeholder={"#0f172a\n#f8fafc\n#38bdf8\ntext-rose-500"}
        info="One per line, or separated by commas. HEX, rgb(), hsl(), oklch(), CSS names and Tailwind classes work."
      />
    </Form>
  );
}
