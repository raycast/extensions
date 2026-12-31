import { LaunchProps } from "@raycast/api";
import { sendMusouAgentAlert } from "./lib/musou";

export default async function Command(
  props: LaunchProps<{ arguments: Arguments.SendAgentAlert }>,
) {
  await sendMusouAgentAlert(props.arguments.message);
}
