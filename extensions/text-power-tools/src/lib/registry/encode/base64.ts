import { parseIntParam } from "../../params";
import { Base64Alphabet, Base64Mode, transformBase64 } from "../../transforms/encode/base64";
import { CommandDefinition } from "../../types";
import { DIRECTION_OPTIONS, SCOPE_OPTIONS_WHOLE_DEFAULT } from "./shared";

export const base64Command: CommandDefinition = {
  id: "textPowerTools.base64",
  cliName: "cmd-base64",
  title: "Base64 Encode / Decode",
  category: "EncodeDecode",
  kind: "transform",
  customView: "optionList",
  keywords: ["base64", "base64url", "b64", "encode", "decode", "image", "data", "uri", "datauri"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "encode",
      requireInlineSelection: true,
      options: DIRECTION_OPTIONS,
    },
    { name: "scope", label: "Scope", type: "select", defaultValue: "whole", options: SCOPE_OPTIONS_WHOLE_DEFAULT },
    {
      name: "lineWidth",
      label: "Line Width",
      type: "number",
      defaultValue: "0",
      placeholder: "0 (no wrap)",
      inline: false,
    },
    {
      name: "alphabet",
      label: "Alphabet",
      type: "select",
      defaultValue: "standard",
      inline: false,
      options: [
        { title: "Standard (+ /)", value: "standard" },
        { title: "URL-safe (- _)", value: "base64url" },
      ],
    },
    {
      name: "padding",
      label: "Padding (=)",
      type: "select",
      defaultValue: "yes",
      inline: false,
      options: [
        { title: "Keep padding (=)", value: "yes" },
        { title: "Strip padding", value: "no" },
      ],
    },
    {
      name: "mode",
      label: "Input Mode",
      type: "select",
      defaultValue: "base64",
      inline: false,
      options: [
        { title: "Text ↔ Base64", value: "base64" },
        { title: "Image File(s) → Data URI", value: "imageToDataUri" },
      ],
    },
  ],
  execute: (ctx) => {
    const lineWidth = parseIntParam(ctx.params.lineWidth, 0, "Line width");
    const alphabet: Base64Alphabet = ctx.params.alphabet === "base64url" ? "base64url" : "standard";
    const padding = ctx.params.padding !== "no";
    const mode: Base64Mode = ctx.params.mode === "imageToDataUri" ? "imageToDataUri" : "base64";
    return {
      output: transformBase64(
        ctx.input,
        ctx.params.direction === "decode" ? "decode" : "encode",
        ctx.params.scope === "eachLine",
        lineWidth,
        { alphabet, padding, mode },
      ),
    };
  },
};
