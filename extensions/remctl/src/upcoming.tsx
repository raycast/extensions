import { RemindersView } from "./components/RemindersView";
import { withRemctl } from "./components/SetupScreen";

function Command() {
  return <RemindersView initialView="upcoming" isRoot />;
}

export default withRemctl(Command);
