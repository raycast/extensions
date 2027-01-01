import { runAppAction } from "./lib/app";
import { APP_ACTIONS } from "./lib/binary";

export default function Command() {
  return runAppAction(APP_ACTIONS.manageConnections);
}
