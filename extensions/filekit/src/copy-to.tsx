import { useMemo } from "react";
import { DestinationPicker } from "./components/DestinationPicker";
import { SelectionGate } from "./components/SelectionGate";
import { transferItems } from "./lib/actions/flows";
import { showFailure } from "./lib/feedback";
import { getPrefs } from "./lib/prefs";

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  return (
    <SelectionGate>
      {(paths) => (
        <DestinationPicker
          verb="Copy"
          sources={paths}
          onPick={(dir) => transferItems(paths, dir, "copy", prefs).catch(showFailure)}
        />
      )}
    </SelectionGate>
  );
}
