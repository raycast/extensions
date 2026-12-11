import { LaunchProps, PopToRootType, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { addStartersOnce, addThoughtWithUndo } from "./store";

export default async function Command(props: LaunchProps<{ arguments: Arguments.Dump }>) {
  try {
    const text = props.arguments.text?.trim();
    if (!text) {
      await showHUD("Nothing to save: type a thought after “dump”");
      return;
    }
    await addStartersOnce();
    await addThoughtWithUndo(text);
    // Saved: come back to a clean Raycast next time instead of "Dump Thought → <the same text>".
    await showHUD("Out of your head. It's in your inbox.", {
      clearRootSearch: true,
      popToRootType: PopToRootType.Immediate,
    });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't save your thought" });
  }
}
