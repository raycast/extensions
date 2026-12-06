import { cutItems } from "./lib/actions/flows";
import { runOnSelection } from "./lib/actions/command";

export default function Command() {
  return runOnSelection((paths) => cutItems(paths));
}
