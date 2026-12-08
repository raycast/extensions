import { Form } from "@raycast/api";
import { ToolForm, type ToolValues } from "./components/ToolForm";
import { splitAfterPages, splitBy, type SplitType } from "./lib/tools";
import { isPositiveInteger, isSize, isSplitPoints, sortSplitPoints } from "./lib/validation";

type Mode = "after" | SplitType;

interface Values extends ToolValues {
  mode: string;
  value: string;
}

const FIELDS: Record<
  Mode,
  { title: string; placeholder: string; problem: string; isValid: (value: string) => boolean }
> = {
  after: {
    title: "Split After Pages",
    placeholder: "2,5",
    problem: "Example: 2,5",
    isValid: isSplitPoints,
  },
  size: { title: "Maximum Size", placeholder: "10MB", problem: "Example: 10MB", isValid: isSize },
  pages: { title: "Pages per File", placeholder: "5", problem: "Whole number", isValid: isPositiveInteger },
  files: { title: "Number of Files", placeholder: "3", problem: "Whole number", isValid: isPositiveInteger },
};

export default function Command() {
  return (
    <ToolForm<Values>
      submitTitle="Split PDF"
      progressTitle="Splitting PDF"
      initialValues={{ mode: "after", value: "" }}
      validate={({ mode, value }) => {
        const field = FIELDS[mode as Mode];
        return { value: field.isValid(value) ? undefined : field.problem };
      }}
      buildRequests={({ files, mode, value }) => {
        const compact = value.replace(/\s/g, "");
        return files.map((file) =>
          mode === "after"
            ? splitAfterPages(file, sortSplitPoints(compact))
            : splitBy(file, mode as SplitType, compact),
        );
      }}
    >
      {({ values, item }) => (
        <>
          <Form.Dropdown title="Split" {...item("mode")}>
            <Form.Dropdown.Item value="after" title="After Given Pages" />
            <Form.Dropdown.Item value="size" title="By File Size" />
            <Form.Dropdown.Item value="pages" title="By Pages per File" />
            <Form.Dropdown.Item value="files" title="By Number of Files" />
          </Form.Dropdown>
          <Form.TextField
            title={FIELDS[values.mode as Mode].title}
            placeholder={FIELDS[values.mode as Mode].placeholder}
            {...item("value")}
          />
          <Form.Description text="The result is a ZIP file saved next to the original." />
        </>
      )}
    </ToolForm>
  );
}
