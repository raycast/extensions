import { Form } from "@raycast/api";
import { ToolForm, type ToolValues } from "./components/ToolForm";
import { extractPages, rearrangePreset, removePages, rotate, type ToolRequest } from "./lib/tools";
import { isPageList } from "./lib/validation";

interface Values extends ToolValues {
  operation: string;
  angle: string;
  pages: string;
  preset: string;
}

const PRESETS = [
  ["REVERSE_ORDER", "Reverse Order"],
  ["REMOVE_FIRST", "Remove First Page"],
  ["REMOVE_LAST", "Remove Last Page"],
  ["REMOVE_FIRST_AND_LAST", "Remove First and Last Pages"],
  ["ODD_EVEN_SPLIT", "Odd Pages, Then Even Pages"],
  ["DUPLEX_SORT", "Duplex Scan Order"],
];

const needsPages = (operation: string) => operation === "remove" || operation === "extract";

export default function Command() {
  return (
    <ToolForm<Values>
      submitTitle="Organize Pages"
      progressTitle="Organizing pages"
      initialValues={{ operation: "rotate", angle: "90", pages: "", preset: "REVERSE_ORDER" }}
      validate={({ operation, pages }) => ({
        pages: needsPages(operation) && !isPageList(pages) ? "Example: 1,3,5-9" : undefined,
      })}
      buildRequests={(values) => values.files.map((file) => buildRequest(file, values))}
    >
      {({ values, item }) => (
        <>
          <Form.Dropdown title="Operation" {...item("operation")}>
            <Form.Dropdown.Item value="rotate" title="Rotate All Pages" />
            <Form.Dropdown.Item value="remove" title="Remove Pages" />
            <Form.Dropdown.Item value="extract" title="Extract or Reorder Pages" />
            <Form.Dropdown.Item value="preset" title="Apply a Preset Order" />
          </Form.Dropdown>
          {values.operation === "rotate" && (
            <Form.Dropdown title="Clockwise" {...item("angle")}>
              <Form.Dropdown.Item value="90" title="90°" />
              <Form.Dropdown.Item value="180" title="180°" />
              <Form.Dropdown.Item value="270" title="270°" />
            </Form.Dropdown>
          )}
          {needsPages(values.operation) && (
            <Form.TextField
              title={values.operation === "remove" ? "Pages to Remove" : "Pages to Keep, in Order"}
              placeholder="1,3,5-9"
              {...item("pages")}
            />
          )}
          {values.operation === "preset" && (
            <Form.Dropdown title="Preset" {...item("preset")}>
              {PRESETS.map(([value, title]) => (
                <Form.Dropdown.Item key={value} value={value} title={title} />
              ))}
            </Form.Dropdown>
          )}
        </>
      )}
    </ToolForm>
  );
}

function buildRequest(file: string, values: Values): ToolRequest {
  const pages = values.pages.replace(/\s/g, "");
  switch (values.operation) {
    case "remove":
      return removePages(file, pages);
    case "extract":
      return extractPages(file, pages);
    case "preset":
      return rearrangePreset(file, values.preset);
    default:
      return rotate(file, Number(values.angle));
  }
}
