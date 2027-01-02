import { HashAlgorithm, HashMode, HashOutputFormat, hashTextWithVerification } from "../../transforms/encode/hash";
import { CommandDefinition } from "../../types";

export const hashTextCommand: CommandDefinition = {
  id: "textPowerTools.hashText",
  cliName: "cmd-hash-text",
  lineBased: false,
  title: "Hash Text",
  category: "EncodeDecode",
  kind: "transform",
  customView: "optionList",
  keywords: ["hash", "digest", "checksum", "file", "md5", "sha1", "sha224", "sha256", "sha384", "sha512", "random"],
  parameters: [
    {
      name: "algorithm",
      label: "Algorithm",
      type: "select",
      defaultValue: "sha256",
      requireInlineSelection: true,
      options: [
        { title: "MD5", value: "md5" },
        { title: "SHA-1", value: "sha1" },
        { title: "SHA-224", value: "sha224" },
        { title: "SHA-256", value: "sha256" },
        { title: "SHA-384", value: "sha384" },
        { title: "SHA-512", value: "sha512" },
      ],
    },
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "whole",
      options: [
        { title: "Whole text", value: "whole" },
        { title: "Each line", value: "eachLine" },
        { title: "Random hashes", value: "random" },
        { title: "Local file(s)", value: "file" },
      ],
    },
    {
      name: "count",
      label: "Count",
      type: "number",
      defaultValue: "5",
      placeholder: "5",
    },
    {
      name: "outputFormat",
      label: "Output Format",
      type: "select",
      defaultValue: "hexLower",
      inline: false,
      options: [
        { title: "Hex (lowercase)", value: "hexLower" },
        { title: "Hex (uppercase)", value: "hexUpper" },
        { title: "Base64", value: "base64" },
      ],
    },
    {
      name: "expectedHash",
      label: "Expected Hash (Verify)",
      type: "text",
      placeholder: "Optional digest to compare against",
      required: false,
      inline: false,
      persist: false,
    },
  ],
  execute: (ctx) => {
    const allowed: HashAlgorithm[] = ["md5", "sha1", "sha224", "sha256", "sha384", "sha512"];
    const algorithm: HashAlgorithm = allowed.includes(ctx.params.algorithm as HashAlgorithm)
      ? (ctx.params.algorithm as HashAlgorithm)
      : "sha256";
    const mode: HashMode =
      ctx.params.mode === "eachLine" || ctx.params.mode === "random" || ctx.params.mode === "file"
        ? ctx.params.mode
        : "whole";
    const outputFormat: HashOutputFormat =
      ctx.params.outputFormat === "hexUpper" || ctx.params.outputFormat === "base64"
        ? ctx.params.outputFormat
        : "hexLower";
    return hashTextWithVerification(
      ctx.input,
      algorithm,
      mode,
      ctx.params.count,
      outputFormat,
      ctx.params.expectedHash,
    );
  },
};
