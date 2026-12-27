import { getPreferenceValues, LaunchProps } from "@raycast/api";
import ResultView from "./common";

export default function Fix(props: LaunchProps) {
  const { prompt_fix, model_fix } = getPreferenceValues();
  const toastTitle = "Fixing...";
  return ResultView(prompt_fix, model_fix, toastTitle, true, undefined, props.fallbackText);
}
