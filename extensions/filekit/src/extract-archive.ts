import { extractSelection } from "./lib/actions/archive-flows";
import { runOnSelection } from "./lib/actions/command";

export default function Command() {
  return runOnSelection((paths, prefs) => extractSelection(paths, prefs));
}
