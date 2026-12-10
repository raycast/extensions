import { getPreferenceValues, popToRoot } from "@raycast/api";
import { NewStreamForm } from "./forms.tsx";
import type { Settings } from "./workstream.ts";

export default function NewWorkstream() {
  return (
    <NewStreamForm
      settings={getPreferenceValues<Settings>()}
      onDone={() => void popToRoot()}
    />
  );
}
