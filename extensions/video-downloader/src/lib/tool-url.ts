import validator from "validator";

// An AI tool's URL comes from the model, not from a form that checked it. Text
// starting with "-" would reach yt-dlp as an option, so it is refused too.
export function checkToolUrl(url: string): string {
  const trimmed = url.trim();
  if (trimmed.startsWith("-") || !validator.isURL(trimmed, { require_protocol: false })) {
    throw new Error(`Not a video link: ${trimmed.slice(0, 100)}`);
  }
  return trimmed;
}
