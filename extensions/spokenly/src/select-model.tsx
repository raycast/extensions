import ModelList from "./model-list";
import { SPOKENLY_MODELS_URL } from "./lib/urls";

export default function SelectModel() {
  return (
    <ModelList
      prefKey="transcriptionModelID"
      pickerURL={SPOKENLY_MODELS_URL}
      pickerTitle="Open AI Models in Spokenly"
    />
  );
}
