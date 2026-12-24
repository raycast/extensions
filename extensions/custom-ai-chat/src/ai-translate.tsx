import { LaunchProps } from "@raycast/api";
import { TranslateView } from "./ui/TranslateView";

type TranslateLaunchProps = LaunchProps<{ arguments: Arguments.AiTranslate }>;

export default function Command(props: TranslateLaunchProps) {
  return <TranslateView language={props.arguments.language} />;
}
