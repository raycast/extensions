import { type LaunchProps } from "@raycast/api";
import { MemeGrid } from "./MemeGrid";
import { clipboardImage } from "./image";

/** Memes for the image on the clipboard, or for a screen selection when "Make Meme from Screenshot" opens this. */
export default function Command(props: LaunchProps<{ launchContext?: { file?: string } }>) {
  const file = props.launchContext?.file;
  return (
    <MemeGrid
      picture={async () => file ?? (await clipboardImage())}
      emptyHint="No image on the clipboard. Copy a screenshot (⌃⇧⌘4) or use Make Meme from Screenshot."
    />
  );
}
