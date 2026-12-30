import { LaunchProps } from "@raycast/api";
import { ReminderForm } from "./components/ReminderForm";
import { withRemctl } from "./components/SetupScreen";

function Command(props: LaunchProps) {
  return <ReminderForm isRoot draftValues={props.draftValues} defaults={{ title: props.fallbackText }} />;
}

export default withRemctl(Command);
