import { LaunchProps } from "@raycast/api";
import { runInPlaceCommand } from "./lib/command-in-place";

type TranslateInPlaceLaunchProps = LaunchProps<{ arguments: Arguments.AiTranslateInPlace }>;

/** No-view command: translate the selection and replace it in place, with guarded write-back. */
export default async function Command(props: TranslateInPlaceLaunchProps) {
  await runInPlaceCommand({
    commandId: "translate-in-place",
    commandTitle: "Translate in Place",
    workingTitle: "Translating…",
    successTitle: "Replaced with translation",
    language: props.arguments.language,
  });
}
