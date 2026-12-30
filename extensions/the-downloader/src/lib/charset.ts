// Web pages declare their text encoding in three places. Older Czech sites, for
// one, still serve windows-1250 or ISO-8859-2; read as UTF-8 their letters turn
// into question marks. The order follows the HTML standard: a byte-order mark,
// then the Content-Type header, then a <meta> tag near the top, then UTF-8. A
// page that declares nothing and isn't UTF-8 is read by what its bytes look like.

const BOMS: [number[], string][] = [
  [[0xef, 0xbb, 0xbf], "utf-8"],
  [[0xff, 0xfe], "utf-16le"],
  [[0xfe, 0xff], "utf-16be"],
];

/** How far into the page to look for a <meta> charset. */
const PRESCAN_BYTES = 4096;

function fromBom(head: Buffer): string | undefined {
  return BOMS.find(([bytes]) => bytes.every((b, i) => head[i] === b))?.[1];
}

function fromContentType(contentType: string | undefined): string | undefined {
  return /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType ?? "")?.[1];
}

function fromMeta(head: Buffer): string | undefined {
  // Latin-1 maps every byte to one character, so ASCII markup reads the same in any charset.
  const text = head.subarray(0, PRESCAN_BYTES).toString("latin1");
  const direct = /<meta[^>]*?\bcharset\s*=\s*["']?([\w.:-]+)/i.exec(text);
  // XHTML served as HTML may say it only in its XML declaration.
  return (direct ?? /^\s*<\?xml[^>]*?\bencoding\s*=\s*["']([\w.:-]+)/i.exec(text))?.[1];
}

/** The page's charset label, lower-cased: BOM, else header, else <meta>, else `utf-8`. */
export function charsetOf(contentType: string | undefined, head: Buffer): string {
  return declaredCharset(contentType, head) ?? "utf-8";
}

function declaredCharset(contentType: string | undefined, head: Buffer): string | undefined {
  const bom = fromBom(head);
  if (bom) return bom.toLowerCase();
  // A header label the decoder doesn't know (`utf8mb4`) says nothing: ask the <meta> next.
  const header = fromContentType(contentType)?.toLowerCase();
  if (header && isSupported(header)) return header;
  // The <meta> was readable as ASCII, so the page can't be UTF-16: per the HTML
  // standard, such a label means UTF-8.
  const meta = fromMeta(head)?.toLowerCase();
  if (meta) return /^utf-16/.test(meta) ? "utf-8" : meta;
  return header;
}

function isSupported(label: string): boolean {
  try {
    new TextDecoder(label);
    return true;
  } catch {
    return false;
  }
}

/** Languages written in windows-1250; the other Latin ones use windows-1252. */
const CENTRAL_EUROPEAN = /^(?:cs|sk|pl|hu|sl|hr|bs|ro|sq)\b/i;

/**
 * The older encoding of text that isn't UTF-8 and doesn't say what it is: windows-1250 or windows-1252, by the page's
 * language, else by letters only one of them has a use for (š, ž, ť and ý, or ł, ą, ż and ľ inside a word).
 */
function guessLegacy(body: Buffer): string {
  const text = body.toString("latin1");
  const language = /<html[^>]*?\blang\s*=\s*["']?([\w-]+)/i.exec(text.slice(0, PRESCAN_BYTES))?.[1];
  if (language) return CENTRAL_EUROPEAN.test(language) ? "windows-1250" : "windows-1252";
  return /[\x8a\x8d-\x8e\x9a\x9d-\x9e\xdd\xfd]|[a-z][\xb3\xb9\xbe\xbf][a-z]/i.test(text)
    ? "windows-1250"
    : "windows-1252";
}

/** The page as text, decoded with its declared charset (without one that is known: UTF-8, or what it looks like). */
export function decodeHtml(body: Buffer, contentType?: string): string {
  const declared = declaredCharset(contentType, body);
  // TextDecoder drops a matching BOM itself.
  if (declared && isSupported(declared)) return new TextDecoder(declared).decode(body);
  const text = new TextDecoder("utf-8").decode(body);
  // One broken character doesn't make a UTF-8 page something else: more has to be broken than readable.
  const broken = text.split("\ufffd").length - 1;
  if (broken === 0 || (text.match(/[\u0080-\ufffc]/g)?.length ?? 0) >= broken) return text;
  return new TextDecoder(guessLegacy(body)).decode(body);
}
