// The logger's default redaction leaves URL parameters alone, and a signed
// stream URL's parameters let anyone fetch it until it expires. Signing schemes
// vary too much to list, so every value is hidden except these, which only say
// which video or page it is.
const IDENTIFYING = new Set(["v", "list", "index", "id", "t", "p", "page", "quality"]);

export function redactUrlSecrets(text: string): string {
  return text.replace(/([?&])([^=&\s"'#]+)=([^&\s"'#]*)/g, (match, separator: string, name: string) =>
    IDENTIFYING.has(name.toLowerCase()) ? match : `${separator}${name}=***`,
  );
}

export function errorForLog(error: unknown): string {
  return redactUrlSecrets(error instanceof Error ? error.message : String(error));
}
