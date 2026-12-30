import { JwtDirection, decodeJwtWithStatus, transformJwt } from "../../transforms/encode/jwt";
import { CommandDefinition } from "../../types";

export const jwtCommand: CommandDefinition = {
  id: "textPowerTools.jwt",
  cliName: "cmd-jwt",
  lineBased: false,
  title: "JWT Encode / Decode",
  category: "EncodeDecode",
  kind: "transform",
  customView: "optionList",
  keywords: ["jwt", "token", "bearer", "hs256", "json web token", "encode", "decode"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "decode",
      requireInlineSelection: true,
      options: [
        { title: "Decode", value: "decode" },
        { title: "Encode (HS256)", value: "encodeHS256" },
        { title: "Encode (unsigned)", value: "encodeUnsigned" },
      ],
    },
    {
      name: "secret",
      label: "Secret",
      type: "text",
      placeholder: "Signing secret (optional for HS256 verify, required to encode)",
      persist: false,
      inline: false,
    },
  ],
  execute: (ctx) => {
    const direction: JwtDirection =
      ctx.params.direction === "encodeHS256" || ctx.params.direction === "encodeUnsigned"
        ? ctx.params.direction
        : "decode";
    if (direction === "decode") {
      const { output, signatureStatus } = decodeJwtWithStatus(ctx.input, ctx.params.secret);
      return {
        output,
        message: signatureStatus,
      };
    }
    return {
      output: transformJwt(ctx.input, direction, ctx.params.secret),
    };
  },
};
