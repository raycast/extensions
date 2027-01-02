import { JsonYamlDirection, convertJsonYaml } from "../transforms/jsonYaml";
import { CommandDefinition } from "../types";

export const jsonYamlCommand: CommandDefinition = {
  id: "textPowerTools.jsonYaml",
  cliName: "cmd-json-yaml",
  lineBased: false,
  title: "JSON / YAML Convert",
  category: "EncodeDecode",
  kind: "transform",
  customView: "optionList",
  keywords: ["json", "yaml", "yml", "convert", "transform"],
  parameters: [
    {
      name: "direction",
      label: "Direction",
      type: "select",
      defaultValue: "jsonToYaml",
      requireInlineSelection: true,
      options: [
        { title: "JSON → YAML", value: "jsonToYaml" },
        { title: "YAML → JSON", value: "yamlToJson" },
      ],
    },
    {
      name: "indent",
      label: "Indent",
      type: "select",
      defaultValue: "2",
      options: [
        { title: "2 spaces", value: "2" },
        { title: "4 spaces", value: "4" },
      ],
    },
  ],
  execute: (ctx) => {
    const direction: JsonYamlDirection = ctx.params.direction === "yamlToJson" ? "yamlToJson" : "jsonToYaml";
    const indent = ctx.params.indent === "4" ? 4 : 2;
    return {
      output: convertJsonYaml(ctx.input, direction, indent),
    };
  },
};

export const JSON_YAML_COMMANDS: CommandDefinition[] = [jsonYamlCommand];
