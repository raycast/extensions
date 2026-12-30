import { LaunchProps } from "@raycast/api";
import { sendToTellie, sourceName, tellieURL } from "./tellie";

export default async function Command(props: LaunchProps<{ arguments: Arguments.Pulse }>) {
  const text = props.arguments.text.trim();
  const link = props.arguments.link?.trim();
  await sendToTellie(
    tellieURL("update", { text, source: sourceName(), icon: "bolt", link: link || undefined }),
    "Pulsed to Tellie",
  );
}
