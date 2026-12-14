import { Clipboard, Detail, LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import GeneratorForm from "./components/GeneratorForm";
import PaletteGenerator from "./components/PaletteGenerator";
import { extractColors } from "./lib/extract";
import { getPreferences } from "./lib/settings";
import { ContrastContext } from "./lib/types";

type Props = LaunchProps<{ arguments: Arguments.GeneratePalette; launchContext?: ContrastContext }>;

async function readClipboardColor(): Promise<string | undefined> {
  const text = await Clipboard.readText().catch(() => undefined);
  return extractColors(text)[0];
}

/** The base color comes from a pick, the argument, or the last copied color. */
export default function Command(props: Props) {
  const { useClipboard } = getPreferences();
  const given = props.launchContext?.foreground ?? extractColors(props.arguments.color)[0];
  const needsClipboard = useClipboard && !given;
  const clipboard = usePromise(readClipboardColor, [], { execute: needsClipboard });

  if (needsClipboard && clipboard.isLoading) return <Detail isLoading />;

  const color = given ?? clipboard.data;
  const name = props.launchContext?.name ?? props.arguments.name;
  if (color) return <PaletteGenerator color={color} name={name} />;
  return <GeneratorForm name={name} />;
}
