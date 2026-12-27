import { getPreferenceValues, LaunchProps } from "@raycast/api";
import ResultView from "./common";

export default function Summarize(props: LaunchProps) {
  const { prompt_summarize, model_summarize } = getPreferenceValues();
  const toastTitle = "Summarizing...";
  return ResultView(prompt_summarize, model_summarize, toastTitle, true, undefined, props.fallbackText);
}
