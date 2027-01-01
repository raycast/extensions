import { getPreferenceValues, popToRoot } from "@raycast/api";
import { NewStreamForm } from "./forms.tsx";

export default function NewWorkstream() {
  return (
    <NewStreamForm
      settings={getPreferenceValues<Preferences>()}
      onDone={() => void popToRoot()}
    />
  );
}
