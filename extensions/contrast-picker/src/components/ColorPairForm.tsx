import { Form, useNavigation } from "@raycast/api";
import { ReactNode } from "react";
import { useFontSettings } from "../lib/settings";
import { PickFlow } from "../lib/types";
import ContrastForm from "./ContrastForm";

type Props = {
  foreground?: string;
  background?: string;
  flow: PickFlow;
  /** The result view for the submitted colors. */
  result: (foreground: string, background: string) => ReactNode;
};

/** The form for missing colors. It opens the result as a new screen, so Esc returns to the form. */
export default function ColorPairForm(props: Props) {
  const { push } = useNavigation();
  const font = useFontSettings();

  // Wait for the saved font settings. A form that opens with defaults would overwrite them.
  if (font.isLoading) return <Form isLoading />;

  return (
    <ContrastForm
      foreground={props.foreground}
      background={props.background}
      sizePx={font.sizePx}
      weight={font.weight}
      flow={props.flow}
      onSubmit={async (values) => {
        if (values.sizePx) await font.setSize(values.sizePx);
        if (values.weight) await font.setWeight(values.weight);
        push(props.result(values.foreground, values.background));
      }}
    />
  );
}
