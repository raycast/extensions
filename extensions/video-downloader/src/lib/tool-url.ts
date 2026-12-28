import validator from "validator";

// Text starting with "-" would reach yt-dlp as an option, and validator takes
// "--exec=x:y@example.com" for a link with a login in it.
export function isVideoLink(text: string): boolean {
  return !text.trim().startsWith("-") && validator.isURL(text, { require_protocol: false });
}

// A link from outside the form: another app can launch the command with any
// context it likes.
export function givenLink(value: unknown): string | undefined {
  const link = typeof value === "string" ? value.trim() : "";
  return isVideoLink(link) ? link : undefined;
}

// An AI tool's URL comes from the model, not from a form that checked it.
export function checkToolUrl(url: string): string {
  const link = givenLink(url);
  if (!link) throw new Error(`Not a video link: ${url.trim().slice(0, 100)}`);
  return link;
}
