// A title goes into yt-dlp's -o template as literal text, and yt-dlp reads
// that text: "%" starts a field, "$NAME" and a leading "~" expand to paths, and
// "/" makes folders. This returns text that comes out as one plain file name.
// Slashes become the lookalikes yt-dlp uses in its own file names.
export function toOutputTemplateText(title: string): string {
  return title
    .replaceAll("/", "⧸")
    .replaceAll("\\", "⧹")
    .replaceAll("%", "%%")
    .replace(/\$(?=[A-Za-z_{])/g, "＄")
    .replace(/^~/, "～");
}

// A video ID as yt-dlp writes it for %(id)s. The ID comes from the site, so the
// slashes matter twice: the name has to match, and it can't lead elsewhere.
export function toIdFileName(id: string): string {
  return (
    id
      .replace(/[0-9]+(?::[0-9]+)+/g, (time) => time.replaceAll(":", "_"))
      .replaceAll("/", "⧸")
      .replaceAll("\\", "⧹")
      .replace(/["*:<>?|]/g, (char) => String.fromCharCode(char.charCodeAt(0) + 0xfee0))
      .replaceAll("\n", " ")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]/g, "")
  );
}

// yt-dlp runs in the destination folder, and these override any -P in the
// user's yt-dlp config, for the media and for subtitles, so every file lands
// there. A folder path never goes in -P or -o, where yt-dlp expands "$NAME".
// The subtitle path is empty, not ".": with "." yt-dlp sees an existing
// subtitle file under two names, deletes it, then fails.
export const PATHS_HERE = ["--paths", ".", "--paths", "subtitle:"];
