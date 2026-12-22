import { Form } from "@raycast/api";
import { ToolForm, type ToolValues } from "./components/ToolForm";
import { redact } from "./lib/tools";

interface Values extends ToolValues {
  terms: string;
  useRegex: boolean;
  wholeWordSearch: boolean;
  caseSensitive: boolean;
  convertPDFToImage: boolean;
}

export default function Command() {
  return (
    <ToolForm<Values>
      submitTitle="Redact PDF"
      progressTitle="Redacting PDF"
      initialValues={{
        terms: "",
        useRegex: false,
        wholeWordSearch: false,
        caseSensitive: false,
        convertPDFToImage: false,
      }}
      validate={({ terms }) => ({ terms: cleanTerms(terms) ? undefined : "Enter a term" })}
      buildRequests={({ files, terms, useRegex, wholeWordSearch, caseSensitive, convertPDFToImage }) =>
        files.map((file) =>
          redact(file, {
            listOfText: cleanTerms(terms),
            useRegex,
            wholeWordSearch,
            caseSensitive,
            convertPDFToImage,
          }),
        )
      }
    >
      {({ item }) => (
        <>
          <Form.TextArea title="Text to Redact" placeholder="One term per line" {...item("terms")} />
          <Form.Checkbox label="Use regular expressions" {...item("useRegex")} />
          <Form.Checkbox label="Match whole words only" {...item("wholeWordSearch")} />
          <Form.Checkbox label="Match case" {...item("caseSensitive")} />
          <Form.Checkbox
            label="Convert pages to images"
            info="No text stays selectable in the result."
            {...item("convertPDFToImage")}
          />
          <Form.Description text="Only text can be found: run OCR first on scanned pages, and check the result before sharing it." />
        </>
      )}
    </ToolForm>
  );
}

/** Blank lines are dropped: the server reads one term per line. */
function cleanTerms(value: string): string {
  return value
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "")
    .join("\n");
}
