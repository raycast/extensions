import { LaunchProps } from "@raycast/api";
import { SelectionForm, useSelection } from "./components/SelectionForm";

export default function Command(props: LaunchProps<{ arguments: Arguments.ReplyToSelection }>) {
  return <SelectionForm action="reply" selection={useSelection()} instructions={props.arguments.instructions} />;
}
