import { Clipboard, Detail, LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import PaletteForm from "./components/PaletteForm";
import PaletteMatrix from "./components/PaletteMatrix";
import { extractColors } from "./lib/extract";
import { uniqueColors } from "./lib/matrix";
import { colorsFromText } from "./lib/palette-text";
import { loadPalette } from "./lib/palette-store";
import { getPreferences } from "./lib/settings";
import { ContrastContext } from "./lib/types";

type Props = LaunchProps<{ arguments: Arguments.PaletteMatrix; launchContext?: ContrastContext }>;

const CLIPBOARD_ENTRIES = 6;

/** Colors from the newest clipboard entries, newest entry first. */
async function readClipboardPalette(): Promise<string[]> {
  const entries = await Promise.all(
    Array.from({ length: CLIPBOARD_ENTRIES }, (_, offset) => Clipboard.readText({ offset }).catch(() => undefined)),
  );
  return uniqueColors(entries.flatMap((entry) => extractColors(entry)));
}

/**
 * Colors come from a pick or the argument. When there are none, the last palette is used, then the clipboard.
 * Two or more colors open the matrix. Fewer open a form, so a picked color is never lost.
 */
export default function Command(props: Props) {
  const { useClipboard } = getPreferences();
  const given = uniqueColors(props.launchContext?.colors ?? colorsFromText(props.arguments.colors ?? ""));
  const needsFallback = given.length === 0;

  const saved = usePromise(loadPalette, [], { execute: needsFallback });
  const savedColors = uniqueColors(saved.data ?? []);
  const needsClipboard = useClipboard && needsFallback && !saved.isLoading && savedColors.length < 2;
  const clipboard = usePromise(readClipboardPalette, [], { execute: needsClipboard });

  if (needsFallback && (saved.isLoading || (needsClipboard && clipboard.isLoading))) return <Detail isLoading />;

  const colors = !needsFallback ? given : savedColors.length >= 2 ? savedColors : (clipboard.data ?? []);

  if (colors.length >= 2) return <PaletteMatrix colors={colors} />;
  return <PaletteForm colors={colors} />;
}
