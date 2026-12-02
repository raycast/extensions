import { Form, LaunchProps } from "@raycast/api";
import { MainView } from "./ui/MainView";

type AskAiLaunchProps = LaunchProps<{ arguments: Arguments.AskAi; draftValues: Form.Values }>;

export default function Command(props: AskAiLaunchProps) {
  return <MainView prompt={props.arguments.prompt?.trim() ?? ""} draftValues={props.draftValues} />;
}
