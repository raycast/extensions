import { compressSelection } from "./lib/actions/archive-flows";
import { runOnSelection } from "./lib/actions/command";

export default function Command() {
  return runOnSelection((paths, prefs) => compressSelection(paths, prefs));
}
