import { runImageTool } from "./lib/actions/convert-flows";
import { runOnSelection } from "./lib/actions/command";

export default function Command() {
  return runOnSelection((paths, prefs) => runImageTool(paths, prefs, "image:strip-metadata"));
}
