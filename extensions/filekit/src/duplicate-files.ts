import { duplicateItems } from "./lib/actions/flows";
import { runOnSelection } from "./lib/actions/command";

export default function Command() {
  return runOnSelection((paths, prefs) => duplicateItems(paths, prefs));
}
