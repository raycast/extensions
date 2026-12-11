import { LaunchProps, PopToRootType, showHUD } from "@raycast/api";
import { addThoughtWithUndo } from "./store";

export default async function Command(props: LaunchProps<{ arguments: Arguments.Dump }>) {
  const text = props.arguments.text?.trim();
  if (!text) return;
  await addThoughtWithUndo(text);
  // Saved: come back to a clean Raycast next time instead of "Dump Thought → <the same text>".
  await showHUD("Out of your head. It's in your inbox.", {
    clearRootSearch: true,
    popToRootType: PopToRootType.Immediate,
  });
}
