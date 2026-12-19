import { Detail, LaunchProps } from "@raycast/api";
import ColorPairForm from "./components/ColorPairForm";
import VisionResult from "./components/VisionResult";
import { ContrastContext } from "./lib/types";
import { useColorPair } from "./lib/use-color-pair";

type Props = LaunchProps<{ arguments: Arguments.ColorBlindness; launchContext?: ContrastContext }>;

export default function Command(props: Props) {
  const colors = useColorPair(
    props.launchContext?.foreground ?? props.arguments.foreground,
    props.launchContext?.background ?? props.arguments.background,
  );

  if (colors.isLoading) return <Detail isLoading />;

  if (colors.foreground && colors.background) {
    return <VisionResult foreground={colors.foreground} background={colors.background} />;
  }
  return (
    <ColorPairForm
      foreground={colors.foreground}
      background={colors.background}
      flow="vision"
      result={(foreground, background) => <VisionResult foreground={foreground} background={background} />}
    />
  );
}
