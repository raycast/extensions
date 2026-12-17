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
