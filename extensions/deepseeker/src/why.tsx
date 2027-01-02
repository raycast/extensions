import { getPreferenceValues, LaunchProps } from "@raycast/api";
import ResultView from "./common";

export default function Why(props: LaunchProps) {
  const { prompt_why, model_why } = getPreferenceValues();
  const toastTitle = "Explaining...";
  return ResultView(prompt_why, model_why, toastTitle, true, undefined, props.fallbackText);
}
