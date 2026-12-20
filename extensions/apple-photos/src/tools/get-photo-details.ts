import { albumsReadable, assetDetails } from "../api/library";
import { systemLocale } from "../api/locale";
import { exposureParts, formatBytes, formatCoordinates, formatDimensions, formatDuration, mapsUrl } from "../api/model";
import { headAndTail } from "../api/text";
import { fields } from "../ai/input";
import { type ToolItem, clipped, itemById, toolItem } from "../ai/items";
import { explained, failureLine } from "../failure";
import { TEXT_FAILURE, assetText } from "../live-text";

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
  /**
   * The text in a photo or screenshot, as Live Text reads it: a longer one as its first and last
   * 300 characters, so a receipt's total stays. Absent when it has none.
   */
  text?: string;
  /** Why the text couldn't be read, when it couldn't: then whether it has any is unknown. */
  textError?: string;
};

/** The characters of a long text kept at each end, head and tail. */
const TEXT_EDGE = 300;

/** What Show Details shows of one item: camera, exposure, size, place, people, albums, title, caption and text. */
export default function tool(input: Input): Promise<PhotoDetails> {
  return explained(async () => {
    const asset = await itemById(fields(input).id);
    // Numbers as the Mac's region writes them, as Show Details does.
    const [read, locale, withAlbums, textFields] = await Promise.all([
      assetDetails(asset.uuid),
      systemLocale(),
      albumsReadable(),
      // The details stand without it: a picture Live Text can't read says so in textError.
      assetText(asset, { exporting: true }).then(
        (text): Pick<PhotoDetails, "text" | "textError"> => ({ text: text ? headAndTail(text, TEXT_EDGE) : undefined }),
        (error: unknown) => ({ textError: failureLine(error, TEXT_FAILURE) }),
      ),
    ]);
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
      ...textFields,
    };
  });
}
