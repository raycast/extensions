import { RemindersView } from "./components/RemindersView";
import { withRemctl } from "./components/SetupScreen";

function Command() {
  return (
    <RemindersView
      isRoot
      initialView="all"
      searchBarPlaceholder="Search titles, notes, lists, sections, tags, and links"
    />
  );
}

export default withRemctl(Command);
