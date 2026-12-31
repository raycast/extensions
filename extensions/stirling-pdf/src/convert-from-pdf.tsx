import { Form } from "@raycast/api";
import { ToolForm, type ToolValues } from "./components/ToolForm";
import { pdfToImages, pdfToMarkdown, pdfToPdfa, pdfToText, pdfToWord, type ToolRequest } from "./lib/tools";
import { isPageList } from "./lib/validation";

interface Values extends ToolValues {
  format: string;
  singleOrMultiple: string;
  colorType: string;
  dpi: string;
  pageNumbers: string;
  pdfaFormat: string;
}

const IMAGE_FORMATS = ["png", "jpg", "webp", "gif"];

/** The server ignores the page list for one WebP image per page. */
const hasPages = (format: string) => IMAGE_FORMATS.includes(format) && format !== "webp";

export default function Command() {
  return (
    <ToolForm<Values>
      submitTitle="Convert PDF"
      progressTitle="Converting PDF"
      initialValues={{
        format: "docx",
        singleOrMultiple: "multiple",
        colorType: "color",
        dpi: "300",
        pageNumbers: "all",
        pdfaFormat: "pdfa-2b",
      }}
      validate={({ format, pageNumbers }) => ({
        pageNumbers: hasPages(format) && !isPageList(pageNumbers) ? "Example: 1,3,5-9" : undefined,
      })}
      buildRequests={(values) => values.files.map((file) => buildRequest(file, values))}
    >
      {({ values, item }) => (
        <>
          <Form.Dropdown title="Format" {...item("format")}>
            <Form.Dropdown.Section title="Document">
              <Form.Dropdown.Item value="docx" title="Word (.docx)" />
              <Form.Dropdown.Item value="odt" title="OpenDocument (.odt)" />
              <Form.Dropdown.Item value="rtf" title="Rich Text (.rtf)" />
              <Form.Dropdown.Item value="txt" title="Plain Text (.txt)" />
              <Form.Dropdown.Item value="md" title="Markdown (.md)" />
              <Form.Dropdown.Item value="pdfa" title="PDF/A" />
            </Form.Dropdown.Section>
            <Form.Dropdown.Section title="Images">
              <Form.Dropdown.Item value="png" title="PNG" />
              <Form.Dropdown.Item value="jpg" title="JPEG" />
              <Form.Dropdown.Item value="webp" title="WebP" />
              <Form.Dropdown.Item value="gif" title="GIF" />
            </Form.Dropdown.Section>
          </Form.Dropdown>
          {values.format === "pdfa" && (
            <Form.Dropdown title="PDF/A Version" {...item("pdfaFormat")}>
              <Form.Dropdown.Item value="pdfa-1" title="PDF/A-1b" />
              <Form.Dropdown.Item value="pdfa-2b" title="PDF/A-2b" />
              <Form.Dropdown.Item value="pdfa-3b" title="PDF/A-3b" />
            </Form.Dropdown>
          )}
          {IMAGE_FORMATS.includes(values.format) && (
            <>
              {hasPages(values.format) && (
                <Form.TextField title="Pages" placeholder="1,3,5-9" {...item("pageNumbers")} />
              )}
              <Form.Dropdown title="Output" {...item("singleOrMultiple")}>
                <Form.Dropdown.Item value="multiple" title="One Image per Page (ZIP)" />
                <Form.Dropdown.Item value="single" title="One Image with All Pages" />
              </Form.Dropdown>
              <Form.Dropdown title="Resolution" {...item("dpi")}>
                <Form.Dropdown.Item value="72" title="72 DPI" />
                <Form.Dropdown.Item value="150" title="150 DPI" />
                <Form.Dropdown.Item value="300" title="300 DPI" />
              </Form.Dropdown>
              <Form.Dropdown title="Color" {...item("colorType")}>
                <Form.Dropdown.Item value="color" title="Color" />
                <Form.Dropdown.Item value="greyscale" title="Grayscale" />
                <Form.Dropdown.Item value="blackwhite" title="Black and White" />
              </Form.Dropdown>
            </>
          )}
        </>
      )}
    </ToolForm>
  );
}

function buildRequest(file: string, values: Values): ToolRequest {
  switch (values.format) {
    case "docx":
    case "odt":
      return pdfToWord(file, values.format);
    case "rtf":
    case "txt":
      return pdfToText(file, values.format);
    case "md":
      return pdfToMarkdown(file);
    case "pdfa":
      return pdfToPdfa(file, values.pdfaFormat);
    default:
      return pdfToImages(file, {
        imageFormat: values.format,
        singleOrMultiple: values.singleOrMultiple,
        colorType: values.colorType,
        dpi: Number(values.dpi),
        pageNumbers: hasPages(values.format) ? values.pageNumbers.replace(/\s/g, "") : "all",
      });
  }
}
