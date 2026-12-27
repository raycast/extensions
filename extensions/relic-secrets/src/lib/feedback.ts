import { Clipboard, popToRoot, showHUD, showToast, Toast, useNavigation } from "@raycast/api";
import { type GeneratedKind, generateValue } from "./generate";

export async function generateAndCopy(kind: GeneratedKind): Promise<string> {
  const value = generateValue(kind);
  await Clipboard.copy(value, { concealed: true });
  await showToast({ style: Toast.Style.Success, title: "Copied generated value" });
  return value;
}

/** A form opened from a list returns to it. A form that is its own command closes Raycast. */
export function useFinish(onSaved?: () => void) {
  const { pop } = useNavigation();
  return async (message: string) => {
    if (onSaved) {
      onSaved();
      pop();
      await showToast({ style: Toast.Style.Success, title: message });
    } else {
      await showHUD(message);
      await popToRoot();
    }
  };
}
