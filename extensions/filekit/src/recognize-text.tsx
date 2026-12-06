import { Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo } from "react";
import { isOcrImage, isPdf } from "./components/pdf/PdfToolkit";
import { RecognizedTextView } from "./components/pdf/PdfForms";
import { readClipboard } from "./lib/clipboard/read";
import { getSelection } from "./lib/finder/selection";
import { getPrefs } from "./lib/prefs";

type Source = { kind: "files"; paths: string[] } | { kind: "clipboard-image" } | { kind: "none" };

/** Finder selection first (images and PDFs), then a copied image file, then a screenshot on the clipboard. */
async function findSource(): Promise<Source> {
  const selected = await getSelection().catch(() => [] as string[]);
  const readable = selected.filter((p) => isOcrImage(p) || isPdf(p));
  if (readable.length > 0) return { kind: "files", paths: readable };
  const clip = await readClipboard();
  if (clip.file && (isOcrImage(clip.file) || isPdf(clip.file))) return { kind: "files", paths: [clip.file] };
  if (clip.hasImage) return { kind: "clipboard-image" };
  return { kind: "none" };
}

export default function Command() {
  const prefs = useMemo(getPrefs, []);
  const { data, isLoading } = usePromise(findSource, [], { onError: () => undefined });
  if (isLoading || !data) return <Detail isLoading markdown="" />;
  if (data.kind === "none") {
    return (
      <Detail
        navigationTitle="Recognize Text"
        markdown={
          "## Nothing to read\n\nSelect images or PDFs in Finder, or copy a screenshot (⌃⇧⌘4), then run **Recognize Text** again."
        }
      />
    );
  }
  return (
    <RecognizedTextView
      paths={data.kind === "files" ? data.paths : []}
      prefs={prefs}
      passwords={{}}
      clipboardImage={data.kind === "clipboard-image"}
    />
  );
}
