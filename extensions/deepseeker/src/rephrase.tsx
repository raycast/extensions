import { getPreferenceValues, LaunchProps } from "@raycast/api";
import ResultView from "./common";

export default function Rephrase(props: LaunchProps) {
  const { prompt_rephrase, model_rephrase } = getPreferenceValues();
  const toastTitle = "Rephrasing...";
  return ResultView(prompt_rephrase, model_rephrase, toastTitle, true, undefined, props.fallbackText);
}
