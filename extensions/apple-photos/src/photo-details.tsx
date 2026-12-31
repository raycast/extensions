import { Color, Detail, Icon, type Image, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";
import { pathToFileURL } from "url";

import { exportThumbnail } from "./api/export";
import { type LibraryFiles, assetDetails } from "./api/library";
import {
  type Asset,
  type AssetKind,
  type Details,
  type Exposure,
  assetKind,
  exposureParts,
  formatBytes,
  formatCoordinates,
  formatDimensions,
  formatDuration,
  formatDateTime,
  ignore,
  mapsUrl,
  readsText,
} from "./api/model";
import { textMarkdown, textNote } from "./api/text";
import { AssetActions } from "./asset-actions";
import { useEdit, withEdit } from "./edits";
import { failureLine } from "./failure";
import { FIRST_READ, TEXT_FAILURE, assetText } from "./live-text";

type Props = { asset: Asset; files: LibraryFiles; previousApp?: string; locale?: string };

type Tag = { text: string; icon: Image.ImageLike; color: Color };

/** Each kind's icon and colour, as its tag shows them. */
const KIND_STYLE: Record<AssetKind, Omit<Tag, "text">> = {
  Video: { icon: Icon.FilmStrip, color: Color.Purple },
  Screenshot: { icon: Icon.Desktop, color: Color.Magenta },
  "Live Photo": { icon: Icon.BullsEye, color: Color.Yellow },
  Photo: { icon: Icon.Image, color: Color.Blue },
};

/** What the item is, as tags: its kind, then edited and favorite. */
function kindTags(asset: Asset): Tag[] {
  const kind = assetKind(asset);
  return [
    { text: kind, ...KIND_STYLE[kind] },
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

/** The item's image as Markdown, `height` points tall, or a line saying it is on its way or Photos keeps none. */
function previewMarkdown(asset: Asset, image: string | undefined, height: number, exporting = false): string {
  if (!image) {
    return exporting
      ? "Exporting a preview from Photos…"
      : `Photos keeps no preview of this ${asset.kind} on this Mac.`;
  }
  // Parentheses would end Markdown's link early: encode them like the spaces pathToFileURL encodes.
  const url = pathToFileURL(image).href.replace(/\(/g, "%28").replace(/\)/g, "%29");
  return `![Preview](${url}?raycast-height=${height})`;
}

type MetadataProps = {
  /** `Detail.Metadata` or `List.Item.Detail.Metadata`: the same components under two names. */
  Metadata: typeof Detail.Metadata;
  asset: Asset;
  /** What Show Details reads; until then, what the item itself says. */
  details?: Details;
  error?: Error;
  locale?: string;
};

/** What Photos' Info shows of an item: date, kind, camera, size, place, people, albums, title and caption. */
function AssetMetadata({ Metadata, asset, details: data, error, locale }: MetadataProps) {
  const exposure = data ? exposureParts(data.exposure, locale) : [];
  const place = data?.place;
  const hasCamera = Boolean(data?.camera || data?.lens || exposure.length);
  const hasContext = Boolean(asset.location || data?.people.length || data?.albums.length);
  const hasText = Boolean(data?.title || data?.caption);
  return (
    <Metadata>
      <Metadata.Label title="Date" icon={Icon.Calendar} text={formatDateTime(asset.date, locale)} />
      <Metadata.TagList title="Type">
        {kindTags(asset).map((tag) => (
          <Metadata.TagList.Item key={tag.text} {...tag} />
        ))}
      </Metadata.TagList>
      <Metadata.Label title="Filename" icon={Icon.Document} text={asset.filename} />
      {asset.kind === "video" ? (
        <Metadata.Label title="Duration" icon={Icon.Stopwatch} text={formatDuration(asset.duration)} />
      ) : null}
      {data && data.width > 0 ? (
        <Metadata.Label
          title="Dimensions"
          icon={Icon.Maximize}
          text={formatDimensions(data.width, data.height, asset.kind, locale)}
        />
      ) : null}
      {data?.fileSize ? (
        <Metadata.Label title="Size" icon={Icon.HardDrive} text={formatBytes(data.fileSize, locale)} />
      ) : null}
      {hasCamera ? <Metadata.Separator /> : null}
      {data?.camera ? <Metadata.Label title="Camera" icon={Icon.Camera} text={data.camera} /> : null}
      {data?.lens ? <Metadata.Label title="Lens" icon={Icon.Circle} text={data.lens} /> : null}
      {exposure.length > 0 ? (
        <Metadata.TagList title="Exposure">
          {exposure.map(({ part, text }) => (
            <Metadata.TagList.Item key={part} text={text} {...EXPOSURE_STYLE[part]} />
          ))}
        </Metadata.TagList>
      ) : null}
      {hasContext ? <Metadata.Separator /> : null}
      {asset.location ? (
        <Metadata.Label
          title="Place"
          icon={{ source: Icon.Pin, tintColor: Color.Red }}
          text={place ?? formatCoordinates(asset.location)}
        />
      ) : null}
      {asset.location ? (
        <Metadata.Link title="Map" text="Open in Apple Maps" target={mapsUrl(asset.location, place)} />
      ) : null}
      {data && data.people.length > 0 ? (
        <Metadata.TagList title="People">
          {data.people.map((name) => (
            <Metadata.TagList.Item key={name} text={name} icon={Icon.Person} color={Color.Blue} />
          ))}
        </Metadata.TagList>
      ) : null}
      {data && data.albums.length > 0 ? (
        <Metadata.TagList title="Albums">
          {data.albums.map((title) => (
            <Metadata.TagList.Item key={title} text={title} icon={Icon.Layers} color={Color.Purple} />
          ))}
        </Metadata.TagList>
      ) : null}
      {hasText ? <Metadata.Separator /> : null}
      {data?.title ? <Metadata.Label title="Title" icon={Icon.Text} text={data.title} /> : null}
      {data?.caption ? <Metadata.Label title="Caption" icon={Icon.QuoteBlock} text={data.caption} /> : null}
      {error ? (
        <Metadata.Label
          title="Details"
          icon={{ source: Icon.Warning, tintColor: Color.Orange }}
          text={{ value: `Couldn't read them: ${error.message}`, color: Color.Orange }}
        />
      ) : null}
    </Metadata>
  );
}

/** After how long the text section says a read still runs: most take a fraction of a second. */
const READING_NOTE_MS = 1000;

/**
 * The section under the item's preview with its text: read from the picture the library holds, never
 * an export (which would open Photos), once per item, and skipped when the view moved on before its
 * turn. A read past a second says so (the first on a Mac can take a minute); a failed one says why.
 */
function useAssetText(asset: Asset) {
  const abortable = useRef<AbortController | null>(null);
  const { data, isLoading, error } = usePromise(
    (item: Asset) => assetText(item, { signal: abortable.current?.signal }),
    [asset],
    { abortable, execute: readsText(asset), onError: ignore },
  );
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!isLoading) return;
    const timer = setTimeout(() => setSlow(true), READING_NOTE_MS);
    return () => clearTimeout(timer);
  }, [asset.uuid, isLoading]);
  const text = useMemo(() => textMarkdown(data), [data]);
  const textSection = error
    ? textNote(failureLine(error, TEXT_FAILURE))
    : isLoading && slow
      ? textNote(`Reading the text… ${FIRST_READ}.`)
      : text;
  return { textSection, readingText: isLoading };
}

/**
 * An item's details, read once per item and stopped when the view moves on, with the item and its
 * albums as changed from Raycast since: a favorite set here reads nothing again.
 */
function useAssetDetails(item: Asset) {
  const edit = useEdit(item.uuid);
  const abortable = useRef<AbortController | null>(null);
  const { data, isLoading, error } = usePromise(
    (uuid: string) => assetDetails(uuid, abortable.current?.signal),
    [item.uuid],
    { abortable, onError: ignore },
  );
  const asset = useMemo(() => withEdit(item, edit), [item, edit]);
  const details = useMemo(() => {
    if (!data || !edit.albums) return data;
    const albums = [...new Set([...data.albums, ...edit.albums.map((album) => album.title)])];
    return albums.length === data.albums.length ? data : { ...data, albums };
  }, [data, edit.albums]);
  return { asset, details, isLoading, error };
}

/** An item with what Photos' Info shows: date, camera, size, place, people, albums. */
export function PhotoDetails({ asset: pushed, files, previousApp, locale }: Props) {
  const { asset, details, isLoading, error } = useAssetDetails(pushed);
  const { textSection, readingText } = useAssetText(pushed);
  // A photo the library keeps no preview of gets the thumbnail the grid exports, cached on disk.
  const needsExport = !files.preview && !files.thumbnail && asset.kind === "photo";
  const abortable = useRef<AbortController | null>(null);
  const { data: exported, isLoading: exportRunning } = usePromise(
    (item: Asset) => exportThumbnail(item, abortable.current?.signal),
    [pushed],
    { abortable, execute: needsExport, onError: ignore },
  );
  const exporting = needsExport && exportRunning;
  return (
    <Detail
      navigationTitle={asset.filename}
      isLoading={isLoading || exporting || readingText}
      markdown={previewMarkdown(asset, files.preview ?? files.thumbnail ?? exported, 350, exporting) + textSection}
      metadata={
        <AssetMetadata Metadata={Detail.Metadata} asset={asset} details={details} error={error} locale={locale} />
      }
      actions={<AssetActions asset={asset} previousApp={previousApp} place={details?.place} />}
    />
  );
}

/**
 * The List layout's pane beside an item: its preview, and for the selected item the metadata Show
 * Details shows and the text in it, so only that item reads them.
 */
export function ListItemDetail({ asset, files, locale, selected }: Omit<Props, "previousApp"> & { selected: boolean }) {
  const markdown = previewMarkdown(asset, files.preview ?? files.thumbnail, 200);
  if (!selected) return <List.Item.Detail markdown={markdown} />;
  return <SelectedItemDetail asset={asset} locale={locale} markdown={markdown} />;
}

/** The selected item's pane, its details read while it stays selected: moving on stops a read still running. */
function SelectedItemDetail({ asset: item, locale, markdown }: { asset: Asset; locale?: string; markdown: string }) {
  const { asset, details, isLoading, error } = useAssetDetails(item);
  const { textSection, readingText } = useAssetText(item);
  return (
    <List.Item.Detail
      isLoading={isLoading || readingText}
      markdown={markdown + textSection}
      metadata={
        <AssetMetadata
          Metadata={List.Item.Detail.Metadata}
          asset={asset}
          details={details}
          error={error}
          locale={locale}
        />
      }
    />
  );
}
