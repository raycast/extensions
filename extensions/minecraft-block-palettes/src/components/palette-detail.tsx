import { Detail, Icon, useNavigation } from "@raycast/api";
import { getErrorMessage } from "@chrismessina/raycast-kit";
import { pathToFileURL } from "node:url";
import { usePaletteImage } from "../hooks/use-palette-image";
import type { Palette } from "../types";
import { getPaletteBlocks, humanizeBlock } from "../utils/blocks";
import { textureUrl } from "../utils/palette-image";
import { PaletteActions } from "./palette-actions";

const PREVIEW_WIDTH = 576;
const PREVIEW_HEIGHT = 384;

type PaletteDetailProps = {
  palette: Palette;
  /** Starts a search for one of the palette's blocks after navigating back to the grid. */
  onSearchBlock?: (block: string) => void;
};

/** Builds a `file://` URL for a locally cached PNG with Raycast's markdown sizing hints. */
function localImageUrl(filePath: string, width: number, height: number): string {
  const url = pathToFileURL(filePath);
  url.searchParams.set("raycast-width", String(width));
  url.searchParams.set("raycast-height", String(height));
  // Parentheses would terminate the markdown image destination early.
  return url.href.replace(/\(/g, "%28").replace(/\)/g, "%29");
}

export function PaletteDetail({ palette, onSearchBlock }: PaletteDetailProps) {
  const { pop } = useNavigation();
  const blocks = getPaletteBlocks(palette);
  const { imagePath, error: imageError } = usePaletteImage(blocks);

  const preview = imagePath
    ? `![Palette #${palette.id}](${localImageUrl(imagePath, PREVIEW_WIDTH, PREVIEW_HEIGHT)})`
    : imageError
      ? `#### Palette #${palette.id}\n\n_Preview unavailable: ${getErrorMessage(imageError)}_`
      : `#### Palette #${palette.id}\n\n_Loading palette preview…_`;

  const markdown = [
    preview,
    "",
    "### Blocks",
    "",
    ...blocks.map((block, index) => `${index + 1}. ${humanizeBlock(block)}`),
  ].join("\n");

  const searchBlock = onSearchBlock
    ? (block: string) => {
        pop();
        onSearchBlock(block);
      }
    : undefined;

  return (
    <Detail
      navigationTitle={`Palette #${palette.id}`}
      isLoading={!imagePath && !imageError}
      markdown={markdown}
      actions={<PaletteActions palette={palette} imagePath={imagePath} onSearchBlock={searchBlock} />}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Palette" text={`#${palette.id}`} icon={Icon.AppWindowGrid3x3} />
          <Detail.Metadata.Label title="Likes" text={String(palette.likes)} icon={Icon.Heart} />
          <Detail.Metadata.Label title="Posted" text={palette.time_ago || palette.date} icon={Icon.Clock} />
          {palette.featured ? <Detail.Metadata.Label title="Featured" text="Yes" icon={Icon.Star} /> : null}
          <Detail.Metadata.Separator />
          <Detail.Metadata.TagList title="Blocks">
            {blocks.map((block, index) => (
              <Detail.Metadata.TagList.Item
                key={`${block}-${index}`}
                text={humanizeBlock(block)}
                icon={textureUrl(block)}
              />
            ))}
          </Detail.Metadata.TagList>
        </Detail.Metadata>
      }
    />
  );
}
