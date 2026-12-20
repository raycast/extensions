import path from "node:path";

// A link straight to a file (`https://example.com/data.zip`), told by its address alone: no request is made to find
// out. Such a link is downloaded as it is, by the extension's own guarded HTTP code (see `direct-download.ts`), not
// read as a web page. Worker-safe: nothing here reaches Raycast.

/** Video and audio files: a link to one may also be handed to yt-dlp (Video, Audio). */
const MEDIA_EXTENSIONS = new Set(
  ["mp4 m4v mov webm mkv avi wmv flv mpg mpeg 3gp ogv", "mp3 m4a wav flac ogg oga opus aac aiff aif wma alac"]
    .flatMap((group) => group.split(" "))
    .filter(Boolean),
);

/**
 * What counts as a file by its extension: documents and e-books, slides and sheets, archives, disk images and
 * installers, video and audio, pictures, fonts, subtitles, 3D and data formats. Not a page's extension (`html`, `php`,
 * …), not `md`, `markdown` or `txt` (the Markdown mode reads those), not `json` or `xml` (often a page or an API), not
 * `m3u8` or `mpd` (stream lists, which yt-dlp reads), and never `ts` (as often TypeScript source as a video stream).
 */
const FILE_EXTENSIONS = new Set(
  [
    "pdf ps eps djvu epub mobi azw azw3 fb2 cbz cbr doc docx odt rtf tex bib ris pages",
    "ppt pptx pps ppsx odp key xls xlsx ods numbers csv tsv",
    "zip 7z rar tar gz tgz bz2 tbz2 xz txz zst lz lzma cab",
    "dmg pkg iso img exe msi deb rpm apk appimage",
    "jpg jpeg png gif webp avif heic heif bmp tif tiff svg ico psd raw cr2 nef arw dng exr hdr",
    "ttf otf woff woff2",
    "srt vtt ass ssa",
    "obj ply stl gltf glb fbx blend usd usdz abc 3mf step stp",
    "parquet sqlite h5 hdf5 nc npy npz mat sav dta rds feather arrow",
  ]
    .flatMap((group) => group.split(" "))
    .concat([...MEDIA_EXTENSIONS]),
);

/** The extension of the link's last path segment, lowercased, without the dot; "" when it has none. */
export function linkExtension(url: string): string {
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return "";
  }
  const last = pathname.split("/").pop() ?? "";
  let name = last;
  try {
    name = decodeURIComponent(last);
  } catch {
    /* a stray % — read it as it is */
  }
  return path.posix.extname(name).slice(1).toLowerCase();
}

/** True for an http(s) link whose last path segment ends in a file's extension (see `FILE_EXTENSIONS`). */
export function isDirectFileUrl(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  return FILE_EXTENSIONS.has(linkExtension(url));
}

/** True for a direct link to a video or audio file, which yt-dlp can be tried on too. */
export function isMediaFileUrl(url: string): boolean {
  return isDirectFileUrl(url) && MEDIA_EXTENSIONS.has(linkExtension(url));
}
