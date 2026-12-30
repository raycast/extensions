import { LaunchProps } from "@raycast/api";
import { ChatsView } from "./components/ChatsView";

export default function Command(props: LaunchProps<{ launchContext: { conversationId?: string } }>) {
  return <ChatsView initialSelectedId={props.launchContext?.conversationId} />;
}
