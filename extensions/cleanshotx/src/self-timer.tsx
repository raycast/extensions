import { LaunchProps } from "@raycast/api";
import { launchCleanShot, showFailure } from "./utils";

export default async function Command(props: LaunchProps<{ arguments: Arguments.SelfTimer }>) {
  const { action, cursor } = props.arguments ?? {};
  const seconds = props.arguments?.seconds?.trim();

  if (seconds && !/^(?:[1-9]|[1-9][0-9])$/.test(seconds)) {
    return showFailure("Invalid countdown", "Seconds must be a whole number from 1 to 99");
  }

  await launchCleanShot("self-timer", { seconds, cursor, action });
}
