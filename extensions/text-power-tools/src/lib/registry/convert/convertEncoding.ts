import { BomMode, EncodingMode, convertEncoding } from "../../transforms/convert/encoding";
import { CommandDefinition } from "../../types";

function parseBomMode(raw: string | undefined): BomMode {
  if (raw === "add" || raw === "strip") {
    return raw;
  }
  return "keep";
}

const ENCODING_MODES: readonly EncodingMode[] = [
  "toUtf8Hex",
  "fromUtf8Hex",
  "toUtf16LeHex",
  "fromUtf16LeHex",
  "toUtf16BeHex",
  "fromUtf16BeHex",
  "toBinaryBytes",
  "fromBinaryBytes",
  "toDecimalBytes",
  "fromDecimalBytes",
  "toLatin1Hex",
  "fromLatin1Hex",
  "fixMojibakeLatin1ToUtf8",
  "fixMojibakeUtf8ToLatin1",
];

function parseEncodingMode(raw: string | undefined): EncodingMode {
  if (raw && (ENCODING_MODES as readonly string[]).includes(raw)) {
    return raw as EncodingMode;
  }
  return "toUtf8Hex";
}

export const convertEncodingCommand: CommandDefinition = {
  id: "textPowerTools.convertEncoding",
  cliName: "cmd-convert-encoding",
  title: "Convert Character Encoding",
  category: "Convert",
  kind: "transform",
  customView: "optionList",
  lineBased: false,
  keywords: ["encoding", "utf8", "utf16", "latin1", "hex", "binary", "bytes", "decimal", "mojibake"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "toUtf8Hex",
      options: [
        { title: "Text → UTF-8 Hex", value: "toUtf8Hex" },
        { title: "UTF-8 Hex → Text", value: "fromUtf8Hex" },
        { title: "Text → UTF-16LE Hex", value: "toUtf16LeHex" },
        { title: "UTF-16LE Hex → Text", value: "fromUtf16LeHex" },
        { title: "Text → UTF-16BE Hex", value: "toUtf16BeHex" },
        { title: "UTF-16BE Hex → Text", value: "fromUtf16BeHex" },
        { title: "Text → Binary Bytes", value: "toBinaryBytes" },
        { title: "Binary Bytes → Text", value: "fromBinaryBytes" },
        { title: "Text → Decimal Bytes", value: "toDecimalBytes" },
        { title: "Decimal Bytes → Text", value: "fromDecimalBytes" },
        { title: "Text → Latin-1 Hex", value: "toLatin1Hex" },
        { title: "Latin-1 Hex → Text", value: "fromLatin1Hex" },
        { title: "Fix Mojibake (Latin-1 → UTF-8)", value: "fixMojibakeLatin1ToUtf8" },
        { title: "Fix Mojibake (UTF-8 → Latin-1)", value: "fixMojibakeUtf8ToLatin1" },
      ],
    },
    {
      name: "bomMode",
      label: "BOM Handling",
      type: "select",
      defaultValue: "keep",
      inline: false,
      options: [
        { title: "Keep as-is", value: "keep" },
        { title: "Add BOM", value: "add" },
        { title: "Strip BOM", value: "strip" },
      ],
    },
  ],
  execute: (ctx) =>
    convertEncoding(ctx.input, parseEncodingMode(ctx.params.mode), ctx.settings, parseBomMode(ctx.params.bomMode)),
};
