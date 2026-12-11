import { open } from "node:fs/promises";
import { looksBinary } from "../actions/paths";

interface Signature {
  label: string;
  ext: string[];
  test: (b: Buffer) => boolean;
}

const at = (b: Buffer, offset: number, bytes: number[]) => bytes.every((x, i) => b[offset + i] === x);
const ascii = (b: Buffer, offset: number, s: string) => b.subarray(offset, offset + s.length).toString("latin1") === s;

const SIGNATURES: Signature[] = [
  { label: "PNG image", ext: ["png"], test: (b) => at(b, 0, [0x89, 0x50, 0x4e, 0x47]) },
  { label: "JPEG image", ext: ["jpg", "jpeg"], test: (b) => at(b, 0, [0xff, 0xd8, 0xff]) },
  { label: "GIF image", ext: ["gif"], test: (b) => ascii(b, 0, "GIF8") },
  { label: "WebP image", ext: ["webp"], test: (b) => ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP") },
  {
    label: "HEIC image",
    ext: ["heic", "heif"],
    test: (b) => ascii(b, 4, "ftyp") && /^(heic|heix|mif1|msf1)/.test(b.subarray(8, 12).toString("latin1")),
  },
  { label: "AVIF image", ext: ["avif"], test: (b) => ascii(b, 4, "ftypavif") },
  {
    label: "TIFF image",
    ext: ["tif", "tiff"],
    test: (b) => at(b, 0, [0x49, 0x49, 0x2a, 0x00]) || at(b, 0, [0x4d, 0x4d, 0x00, 0x2a]),
  },
  { label: "BMP image", ext: ["bmp"], test: (b) => ascii(b, 0, "BM") },
  { label: "PDF document", ext: ["pdf"], test: (b) => ascii(b, 0, "%PDF") },
  {
    label: "ZIP archive (also docx, xlsx, pptx, epub)",
    ext: ["zip", "docx", "xlsx", "pptx", "epub", "jar", "apk", "odt", "pages", "numbers", "key", "ipa"],
    test: (b) => at(b, 0, [0x50, 0x4b, 0x03, 0x04]),
  },
  { label: "gzip archive", ext: ["gz", "tgz"], test: (b) => at(b, 0, [0x1f, 0x8b]) },
  { label: "bzip2 archive", ext: ["bz2", "tbz", "tbz2"], test: (b) => ascii(b, 0, "BZh") },
  { label: "xz archive", ext: ["xz", "txz"], test: (b) => at(b, 0, [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00]) },
  { label: "7-Zip archive", ext: ["7z"], test: (b) => at(b, 0, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]) },
  { label: "RAR archive", ext: ["rar"], test: (b) => ascii(b, 0, "Rar!") },
  { label: "Disk image", ext: ["dmg"], test: (b) => at(b, 0, [0x78, 0x01]) || at(b, 0, [0x78, 0xda]) },
  { label: "MP3 audio", ext: ["mp3"], test: (b) => ascii(b, 0, "ID3") || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) },
  { label: "WAV audio", ext: ["wav"], test: (b) => ascii(b, 0, "RIFF") && ascii(b, 8, "WAVE") },
  { label: "FLAC audio", ext: ["flac"], test: (b) => ascii(b, 0, "fLaC") },
  { label: "Ogg media", ext: ["ogg", "oga", "opus"], test: (b) => ascii(b, 0, "OggS") },
  {
    label: "MPEG-4 / QuickTime media",
    ext: ["mp4", "m4v", "m4a", "mov", "3gp"],
    test: (b) => ascii(b, 4, "ftyp") || ascii(b, 4, "moov") || ascii(b, 4, "wide"),
  },
  { label: "Matroska / WebM video", ext: ["mkv", "webm"], test: (b) => at(b, 0, [0x1a, 0x45, 0xdf, 0xa3]) },
  { label: "SQLite database", ext: ["sqlite", "db", "sqlite3"], test: (b) => ascii(b, 0, "SQLite format 3") },
  {
    label: "Mach-O executable",
    ext: [""],
    test: (b) => [0xcffaedfe, 0xfeedfacf, 0xcafebabe, 0xcefaedfe].includes(b.readUInt32BE(0)),
  },
  { label: "ELF executable", ext: [""], test: (b) => at(b, 0, [0x7f, 0x45, 0x4c, 0x46]) },
  { label: "Apple binary property list", ext: ["plist"], test: (b) => ascii(b, 0, "bplist") },
  { label: "WebAssembly", ext: ["wasm"], test: (b) => at(b, 0, [0x00, 0x61, 0x73, 0x6d]) },
];

export interface MagicResult {
  label: string;
  /** False when the extension suggests a different type than the contents. */
  extensionMatches: boolean;
}

export function detectFromBytes(head: Buffer, ext: string): MagicResult {
  if (head.length >= 4) {
    for (const sig of SIGNATURES) {
      if (sig.test(head)) return { label: sig.label, extensionMatches: sig.ext.includes(ext) || sig.ext.includes("") };
    }
  }
  if (head.length === 0) return { label: "Empty file", extensionMatches: true };
  if (!looksBinary(head)) {
    const t = head.toString("utf8").trimStart();
    const label = t.startsWith("#!")
      ? `Script (${t.slice(2, t.indexOf("\n") > 0 ? t.indexOf("\n") : 40).trim()})`
      : t.startsWith("<?xml") || t.startsWith("<")
        ? "Text (markup)"
        : t.startsWith("{") || t.startsWith("[")
          ? "Text (JSON-like)"
          : "Text";
    return { label, extensionMatches: true };
  }
  return { label: "Binary data (unknown type)", extensionMatches: true };
}

export async function detectFileType(path: string, ext: string): Promise<MagicResult> {
  const handle = await open(path, "r");
  try {
    const buf = Buffer.alloc(4096);
    const { bytesRead } = await handle.read(buf, 0, 4096, 0);
    return detectFromBytes(buf.subarray(0, bytesRead), ext);
  } finally {
    await handle.close();
  }
}
