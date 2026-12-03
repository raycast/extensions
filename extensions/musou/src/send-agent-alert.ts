import { LaunchProps } from "@raycast/api";
import { sendMusouAgentAlert } from "./lib/musou";

interface SendAgentAlertArguments {
  message: string;
}

export default async function Command(
  props: LaunchProps<{ arguments: SendAgentAlertArguments }>,
) {
  await sendMusouAgentAlert(props.arguments.message);
}
