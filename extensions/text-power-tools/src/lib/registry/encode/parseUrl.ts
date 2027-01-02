import { ParseUrlMode, parseAndTransformUrl } from "../../transforms/parseUrl";
import { CommandDefinition } from "../../types";

export const parseUrlCommand: CommandDefinition = {
  id: "textPowerTools.parseUrl",
  cliName: "cmd-parse-url",
  lineBased: false,
  title: "URL & Query Dissector",
  category: "EncodeDecode",
  kind: "transform",
  customView: "optionList",
  keywords: ["url", "query", "parse", "dissect", "params", "utm", "tracking", "strip", "json", "link"],
  parameters: [
    {
      name: "mode",
      label: "Mode",
      type: "select",
      defaultValue: "toJson",
      options: [
        { title: "URL → JSON breakdown", value: "toJson" },
        { title: "Query string → JSON", value: "queryToJson" },
        { title: "JSON → URL / Query string", value: "jsonToUrl" },
        { title: "Strip tracking params (UTM, fbclid…)", value: "stripTracking" },
        { title: "Keep only allowed query params", value: "keepParams" },
      ],
    },
    {
      name: "allowedParams",
      label: "Allowed Parameters",
      type: "text",
      placeholder: "Comma-separated (e.g. id,page,q)",
      inline: false,
    },
  ],
  execute: (ctx) => {
    const allowed: ParseUrlMode[] = ["toJson", "queryToJson", "jsonToUrl", "stripTracking", "keepParams"];
    const mode: ParseUrlMode = allowed.includes(ctx.params.mode as ParseUrlMode)
      ? (ctx.params.mode as ParseUrlMode)
      : "toJson";
    return parseAndTransformUrl(ctx.input, mode, ctx.params.allowedParams);
  },
};
