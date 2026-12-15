import { albumsReadable, assetDetails } from "../api/library";
import { systemLocale } from "../api/locale";
import { exposureParts, formatBytes, formatCoordinates, formatDimensions, formatDuration, mapsUrl } from "../api/model";
import { fields } from "../ai/input";
import { type ToolItem, clipped, itemById, toolItem } from "../ai/items";
import { explained } from "../failure";

type Input = {
  /** The item's id, as search-photos returns it. */
  id: string;
};

type PhotoDetails = ToolItem & {
  /** The item has edits in Photos. */
  edited: boolean;
  /** A video's length. */
  duration?: string;
  dimensions?: string;
  fileSize?: string;
  camera?: string;
  lens?: string;
  exposure?: string;
  coordinates?: string;
  /** The place in Apple Maps. */
  map?: string;
  /** The people the user named whose faces Photos found in it. */
  people: string[];
  /** The user's albums that hold it; left out when this version of Photos can't be read for albums. */
  albums?: string[];
  /** The title and caption the user gave it, each cut at 500 characters. */
  title?: string;
  caption?: string;
};

/** What Show Details shows of one item: camera, exposure, size, place, people, albums, title and caption. */
export default function tool(input: Input): Promise<PhotoDetails> {
  return explained(async () => {
    const asset = await itemById(fields(input).id);
    // Numbers as the Mac's region writes them, as Show Details does.
    const [read, locale, withAlbums] = await Promise.all([assetDetails(asset.uuid), systemLocale(), albumsReadable()]);
    const exposure = exposureParts(read.exposure, locale).map((part) => part.text);
    return {
      ...toolItem(asset, read.place),
      edited: asset.edited,
      duration: asset.kind === "video" ? formatDuration(asset.duration) : undefined,
      dimensions: read.width > 0 ? formatDimensions(read.width, read.height, asset.kind, locale) : undefined,
      fileSize: read.fileSize ? formatBytes(read.fileSize, locale) : undefined,
      camera: read.camera,
      lens: read.lens,
      exposure: exposure.length > 0 ? exposure.join(", ") : undefined,
      coordinates: asset.location ? formatCoordinates(asset.location) : undefined,
      map: asset.location ? mapsUrl(asset.location, read.place) : undefined,
      people: read.people,
      albums: withAlbums ? read.albums : undefined,
      title: clipped(read.title),
      caption: clipped(read.caption),
    };
  });
}
