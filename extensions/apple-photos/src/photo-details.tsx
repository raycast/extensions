import { Color, Detail, Icon, type Image } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";
import { pathToFileURL } from "url";

import { exportThumbnail } from "./api/export";
import { type LibraryFiles, assetDetails } from "./api/library";
import {
  type Asset,
  type Exposure,
  exposureParts,
  formatBytes,
  formatDimensions,
  formatDuration,
  mapsUrl,
} from "./api/model";
import { AssetActions } from "./asset-actions";

type Props = { asset: Asset; files: LibraryFiles; previousApp?: string; locale?: string };

type Tag = { text: string; icon: Image.ImageLike; color: Color };

/** What the item is, as tags: its kind, then edited and favorite. */
function kindTags(asset: Asset): Tag[] {
  const kind: Tag =
    asset.kind === "video"
      ? { text: "Video", icon: Icon.FilmStrip, color: Color.Purple }
      : asset.screenshot
        ? { text: "Screenshot", icon: Icon.Desktop, color: Color.Magenta }
        : asset.live
          ? { text: "Live Photo", icon: Icon.BullsEye, color: Color.Yellow }
          : { text: "Photo", icon: Icon.Image, color: Color.Blue };
  return [
    kind,
    ...(asset.edited ? [{ text: "Edited", icon: Icon.Wand, color: Color.Orange }] : []),
    ...(asset.favorite ? [{ text: "Favorite", icon: Icon.Heart, color: Color.Red }] : []),
  ];
}

/** Each part of the exposure with its own icon and colour, like the chips in Photos' Info. */
const EXPOSURE_STYLE: Record<keyof Exposure, Omit<Tag, "text">> = {
  iso: { icon: Icon.Sun, color: Color.Yellow },
  aperture: { icon: Icon.CircleProgress75, color: Color.Green },
  shutter: { icon: Icon.Stopwatch, color: Color.Orange },
  focalLength: { icon: Icon.Ruler, color: Color.Purple },
};

/** An item with what Photos' Info shows: date, camera, size, place, people, albums. */
export function PhotoDetails({ asset, files, previousApp, locale }: Props) {
  const { data, isLoading, error } = usePromise(assetDetails, [asset]);
  // A photo the library keeps no preview of gets the thumbnail the grid exports, cached on disk.
  const needsExport = !files.preview && !files.thumbnail && asset.kind === "photo";
  const abortable = useRef<AbortController | null>(null);
  const { data: exported, isLoading: exportRunning } = usePromise(
    (item: Asset) => exportThumbnail(item, abortable.current?.signal),
    [asset],
    { abortable, execute: needsExport, onError: () => undefined },
  );
  const exporting = needsExport && exportRunning;
  const image = files.preview ?? files.thumbnail ?? exported;
  // Parentheses would end Markdown's link early: encode them like the spaces pathToFileURL encodes.
  const markdown = image
    ? `![Preview](${pathToFileURL(image).href.replace(/\(/g, "%28").replace(/\)/g, "%29")}?raycast-height=350)`
    : exporting
      ? "Exporting a preview from Photos…"
      : `Photos keeps no preview of this ${asset.kind} on this Mac.`;
  const exposure = data ? exposureParts(data.exposure, locale) : [];
  const place = data?.place;
  const hasCamera = Boolean(data?.camera || data?.lens || exposure.length);
  const hasContext = Boolean(asset.location || data?.people.length || data?.albums.length);
  const hasText = Boolean(data?.title || data?.caption);
  return (
    <Detail
      navigationTitle={asset.filename}
      isLoading={isLoading || exporting}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Date"
            icon={Icon.Calendar}
            text={asset.date.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}
          />
          <Detail.Metadata.TagList title="Type">
            {kindTags(asset).map((tag) => (
              <Detail.Metadata.TagList.Item key={tag.text} {...tag} />
            ))}
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label title="Filename" icon={Icon.Document} text={asset.filename} />
          {asset.kind === "video" ? (
            <Detail.Metadata.Label title="Duration" icon={Icon.Stopwatch} text={formatDuration(asset.duration)} />
          ) : null}
          {data && data.width > 0 ? (
            <Detail.Metadata.Label
              title="Dimensions"
              icon={Icon.Maximize}
              text={formatDimensions(data.width, data.height, asset.kind, locale)}
            />
          ) : null}
          {data?.fileSize ? (
            <Detail.Metadata.Label title="Size" icon={Icon.HardDrive} text={formatBytes(data.fileSize, locale)} />
          ) : null}
          {hasCamera ? <Detail.Metadata.Separator /> : null}
          {data?.camera ? <Detail.Metadata.Label title="Camera" icon={Icon.Camera} text={data.camera} /> : null}
          {data?.lens ? <Detail.Metadata.Label title="Lens" icon={Icon.Circle} text={data.lens} /> : null}
          {exposure.length > 0 ? (
            <Detail.Metadata.TagList title="Exposure">
              {exposure.map(({ part, text }) => (
                <Detail.Metadata.TagList.Item key={part} text={text} {...EXPOSURE_STYLE[part]} />
              ))}
            </Detail.Metadata.TagList>
          ) : null}
          {hasContext ? <Detail.Metadata.Separator /> : null}
          {asset.location ? (
            <Detail.Metadata.Label
              title="Place"
              icon={{ source: Icon.Pin, tintColor: Color.Red }}
              text={place ?? `${asset.location.latitude.toFixed(4)}, ${asset.location.longitude.toFixed(4)}`}
            />
          ) : null}
          {asset.location ? (
            <Detail.Metadata.Link title="Map" text="Open in Apple Maps" target={mapsUrl(asset.location, place)} />
          ) : null}
          {data && data.people.length > 0 ? (
            <Detail.Metadata.TagList title="People">
              {data.people.map((name) => (
                <Detail.Metadata.TagList.Item key={name} text={name} icon={Icon.Person} color={Color.Blue} />
              ))}
            </Detail.Metadata.TagList>
          ) : null}
          {data && data.albums.length > 0 ? (
            <Detail.Metadata.TagList title="Albums">
              {data.albums.map((title) => (
                <Detail.Metadata.TagList.Item key={title} text={title} icon={Icon.Layers} color={Color.Purple} />
              ))}
            </Detail.Metadata.TagList>
          ) : null}
          {hasText ? <Detail.Metadata.Separator /> : null}
          {data?.title ? <Detail.Metadata.Label title="Title" icon={Icon.Text} text={data.title} /> : null}
          {data?.caption ? <Detail.Metadata.Label title="Caption" icon={Icon.QuoteBlock} text={data.caption} /> : null}
          {error ? (
            <Detail.Metadata.Label
              title="Details"
              icon={{ source: Icon.Warning, tintColor: Color.Orange }}
              text={{ value: `Couldn't read them: ${error.message}`, color: Color.Orange }}
            />
          ) : null}
        </Detail.Metadata>
      }
      actions={<AssetActions asset={asset} previousApp={previousApp} place={place} />}
    />
  );
}
