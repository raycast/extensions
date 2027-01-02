import { HtmlXmlEncodingType, transformHtmlXmlEntities } from "../../transforms/encode/htmlXml";
import { CommandDefinition } from "../../types";
import { DIRECTION_OPTIONS, SCOPE_OPTIONS_WHOLE_DEFAULT } from "./shared";

export const htmlXmlEntitiesCommand: CommandDefinition = {
  id: "textPowerTools.htmlXmlEntities",
  cliName: "cmd-html-xml-entities",
  title: "HTML / XML Entities Encode / Decode",
  category: "EncodeDecode",
  kind: "transform",
  customView: "optionList",
  keywords: ["html", "xml", "entities", "encode", "decode"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "encode",
      requireInlineSelection: true,
      options: DIRECTION_OPTIONS,
    },
    {
      name: "format",
      label: "Format",
      type: "select",
      defaultValue: "html",
      options: [
        { title: "HTML (special chars)", value: "html" },
        { title: "HTML (including non-ASCII)", value: "htmlNonAscii" },
        { title: "HTML (all named references)", value: "htmlAllNamed" },
        { title: "XML", value: "xml" },
      ],
    },
    { name: "scope", label: "Scope", type: "select", defaultValue: "whole", options: SCOPE_OPTIONS_WHOLE_DEFAULT },
    {
      name: "preserveEntities",
      label: "Preserve Entities",
      type: "select",
      defaultValue: "no",
      inline: false,
      options: [
        { title: "No (encode all)", value: "no" },
        { title: "Yes (skip valid entities)", value: "yes" },
      ],
    },
  ],
  execute: (ctx) => {
    const allowed: HtmlXmlEncodingType[] = ["html", "htmlNonAscii", "htmlAllNamed", "xml"];
    const format: HtmlXmlEncodingType = allowed.includes(ctx.params.format as HtmlXmlEncodingType)
      ? (ctx.params.format as HtmlXmlEncodingType)
      : "html";
    return {
      output: transformHtmlXmlEntities(
        ctx.input,
        format,
        ctx.params.direction === "decode" ? "decode" : "encode",
        ctx.params.scope === "eachLine",
        ctx.params.preserveEntities === "yes",
      ),
    };
  },
};
