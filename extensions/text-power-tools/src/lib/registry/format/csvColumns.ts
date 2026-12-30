import { CsvColumnOperation, auditTable, transformCsvColumns } from "../../transforms/csv";
import { CommandDefinition } from "../../types";

export const csvColumnsCommand: CommandDefinition = {
  id: "textPowerTools.csvColumns",
  cliName: "cmd-csv-columns",
  title: "CSV Column Tools",
  category: "Format",
  kind: "transform",
  lineBased: false,
  keywords: [
    "csv",
    "columns",
    "reorder",
    "select",
    "remove",
    "drop",
    "rename",
    "rfc4180",
    "table",
    "fill",
    "audit",
    "validate",
    "inspect",
  ],
  parameters: [
    {
      name: "operation",
      label: "Operation",
      type: "select",
      defaultValue: "selectReorder",
      requireInlineSelection: true,
      options: [
        { title: "Select / Reorder columns", value: "selectReorder" },
        { title: "Remove columns", value: "remove" },
        { title: "Rename columns", value: "rename" },
        { title: "Fill down empty cells", value: "fillDown" },
        { title: "Fill empty cells with custom text", value: "fillEmpty" },
        { title: "Audit table (validate & inspect)", value: "audit" },
      ],
    },
    {
      name: "columns",
      label: "Columns / Rename Map",
      type: "text",
      required: false,
      placeholder: "e.g. 2,1 or id,name or old=new",
    },
    {
      name: "groupColumn",
      label: "Group Boundary Column (for Fill Down)",
      type: "text",
      defaultValue: "",
      required: false,
      inline: false,
      placeholder: "Optional column name or 1-based index",
    },
    {
      name: "fillText",
      label: "Fill Text (for Fill Empty)",
      type: "text",
      defaultValue: "",
      required: false,
      inline: false,
      placeholder: "e.g. N/A or 0",
    },
  ],
  execute: (ctx) => {
    const opRaw = ctx.params.operation;
    if (opRaw === "audit") {
      const res = auditTable(ctx.input);
      return { output: res.output, message: res.message };
    }
    const operation: CsvColumnOperation =
      opRaw === "remove" || opRaw === "rename" || opRaw === "fillDown" || opRaw === "fillEmpty"
        ? opRaw
        : "selectReorder";
    return {
      output: transformCsvColumns(ctx.input, operation, ctx.params.columns ?? "", {
        groupColumn: ctx.params.groupColumn,
        fillText: ctx.params.fillText,
      }),
    };
  },
};
