import { Clipboard, Detail, LaunchProps } from "@raycast/api";
import { useLocalStorage, usePromise } from "@raycast/utils";
import PaletteForm from "./components/PaletteForm";
import PaletteMatrix from "./components/PaletteMatrix";
import { extractColors } from "./lib/extract";
import { uniqueColors } from "./lib/matrix";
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
 * Colors come from, in order: a pick, the argument, the last palette, the clipboard.
 * Two or more colors open the matrix. Fewer open a form.
 */
export default function Command(props: Props) {
  const { useClipboard } = getPreferences();
  const saved = useLocalStorage<string[]>("matrix-colors", []);
  const given = uniqueColors(props.launchContext?.colors ?? extractColors(props.arguments.colors));
  const needsSaved = given.length < 2;
  const needsClipboard = useClipboard && needsSaved && !saved.isLoading && (saved.value ?? []).length < 2;
  const clipboard = usePromise(readClipboardPalette, [], { execute: needsClipboard });

  if (needsSaved && (saved.isLoading || (needsClipboard && clipboard.isLoading))) return <Detail isLoading />;

  const fromSaved = uniqueColors(saved.value ?? []);
  const colors =
    given.length >= 2 ? given : fromSaved.length >= 2 ? fromSaved : uniqueColors([...given, ...(clipboard.data ?? [])]);

  if (colors.length >= 2) return <PaletteMatrix colors={colors} />;
  return <PaletteForm colors={colors} />;
}
