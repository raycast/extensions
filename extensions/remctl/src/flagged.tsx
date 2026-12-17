import { RemindersView } from "./components/RemindersView";
import { withRemctl } from "./components/SetupScreen";

function Command() {
  return <RemindersView initialView="flagged" isRoot />;
}

export default withRemctl(Command);
