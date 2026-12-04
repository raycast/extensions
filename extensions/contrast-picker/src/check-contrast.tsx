import { Detail, LaunchProps } from "@raycast/api";
import ColorPairForm from "./components/ColorPairForm";
import ContrastResult from "./components/ContrastResult";
import { ContrastContext } from "./lib/types";
import { useColorPair } from "./lib/use-color-pair";

type Props = LaunchProps<{ arguments: Arguments.CheckContrast; launchContext?: ContrastContext }>;

export default function Command(props: Props) {
  const colors = useColorPair(
    props.launchContext?.foreground ?? props.arguments.foreground,
    props.launchContext?.background ?? props.arguments.background,
  );

  if (colors.isLoading) return <Detail isLoading />;

  if (colors.foreground && colors.background) {
    return <ContrastResult foreground={colors.foreground} background={colors.background} />;
  }
  return (
    <ColorPairForm
      foreground={colors.foreground}
      background={colors.background}
      flow="contrast"
      result={(foreground, background) => <ContrastResult foreground={foreground} background={background} />}
    />
  );
}
