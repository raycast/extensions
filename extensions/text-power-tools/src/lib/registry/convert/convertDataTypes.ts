import { DataTypeErrorMode, DataTypeInputFormat, convertDataTypes } from "../../transforms/dataTypes";
import { CommandDefinition } from "../../types";

function parseInputFormat(raw: string | undefined): DataTypeInputFormat {
  if (raw === "json" || raw === "csv") {
    return raw;
  }
  return "auto";
}

function parseErrorMode(raw: string | undefined): DataTypeErrorMode {
  if (raw === "keep") {
    return "keep";
  }
  return "strict";
}

export const convertDataTypesCommand: CommandDefinition = {
  id: "textPowerTools.convertDataTypes",
  cliName: "cmd-convert-data-types",
  title: "Convert Data Types",
  category: "Convert",
  kind: "transform",
  lineBased: false,
  customView: "optionList",
  keywords: ["types", "schema", "cast", "convert", "json", "csv", "number", "boolean", "date", "string"],
  parameters: [
    {
      name: "inputFormat",
      label: "Input Format",
      type: "select",
      defaultValue: "auto",
      options: [
        { title: "Auto-detect", value: "auto" },
        { title: "JSON Array of Objects", value: "json" },
        { title: "CSV", value: "csv" },
      ],
    },
    {
      name: "schema",
      label: "Schema (field:type, ...)",
      type: "text",
      placeholder: "e.g. age:number,active:boolean,joined:date,code:string",
      required: true,
    },
    {
      name: "onError",
      label: "On Invalid / Unsafe Value",
      type: "select",
      defaultValue: "strict",
      options: [
        { title: "Strict (throw error)", value: "strict" },
        { title: "Keep original (warn)", value: "keep" },
      ],
    },
    {
      name: "customNullValues",
      label: "Custom Null Values",
      type: "text",
      defaultValue: "",
      placeholder: "e.g. N/A,NULL,- or col:N/A",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) =>
    convertDataTypes(ctx.input, {
      inputFormat: parseInputFormat(ctx.params.inputFormat),
      schema: ctx.params.schema ?? "",
      onError: parseErrorMode(ctx.params.onError),
      customNullValues: ctx.params.customNullValues,
    }),
};
