import { LaunchProps } from "@raycast/api";
import { openMacShot } from "./actions";

export default async function Command(props: LaunchProps<{ arguments: Arguments.OcrTranslate }>) {
  const { target } = props.arguments;
  await openMacShot("ocr-translate", "Capture and Translate", target ? { target } : {});
}
