import { showHUD } from "@raycast/api";
import { basename } from "node:path";
import { DestinationPicker } from "./components/DestinationPicker";
import { showFailure } from "./lib/feedback";
import { goToFolder } from "./lib/macos/finder";

/** Jump the front Finder window to a favorite, recent, suggested or typed folder. */
export default function Command() {
  return (
    <DestinationPicker
      verb="Go"
      sources={[]}
      onPick={(dir) =>
        goToFolder(dir)
          .then(() => showHUD(`Opened ${basename(dir) || "/"}`))
          .catch(showFailure)
      }
    />
  );
}
