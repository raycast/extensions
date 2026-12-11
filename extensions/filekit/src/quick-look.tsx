import { QuickLookView } from "./components/macos/QuickLookView";
import { SelectionGate } from "./components/SelectionGate";

export default function Command() {
  return <SelectionGate>{(paths) => <QuickLookView paths={paths} />}</SelectionGate>;
}
