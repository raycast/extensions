import { Form } from "@raycast/api";
import { ToolForm, type ToolValues } from "./components/ToolForm";
import { filterFiles, IMAGE_EXTENSIONS, OFFICE_EXTENSIONS, sortByName } from "./lib/finder";
import { imagesToPdf, officeToPdf, urlToPdf } from "./lib/tools";

type Source = "office" | "images" | "url";

const EXTENSIONS: Record<Source, string[] | null> = { office: OFFICE_EXTENSIONS, images: IMAGE_EXTENSIONS, url: null };

const SELECTABLE_EXTENSIONS = [...OFFICE_EXTENSIONS, ...IMAGE_EXTENSIONS];

interface Values extends ToolValues {
  source: string;
  url: string;
  fitOption: string;
  autoRotate: boolean;
}

export default function Command() {
  return (
    <ToolForm<Values>
      submitTitle="Convert to PDF"
      progressTitle="Converting to PDF"
      initialValues={{ source: "office", url: "", fitOption: "maintainAspectRatio", autoRotate: false }}
      acceptedExtensions={({ source }) => EXTENSIONS[source as Source]}
      selectableExtensions={SELECTABLE_EXTENSIONS}
      valuesForSelection={(files) =>
        files.length > 0 && filterFiles(files, IMAGE_EXTENSIONS).length === files.length ? { source: "images" } : {}
      }
      validate={({ source, url }) => ({
        url: source === "url" && !isWebUrl(url) ? "Enter a web address" : undefined,
      })}
      buildRequests={({ source, files, url, fitOption, autoRotate }) => {
        if (source === "url") return [urlToPdf(url.trim())];
        if (source === "office") return files.map(officeToPdf);
        return [imagesToPdf(sortByName(files), { fitOption, autoRotate })];
      }}
    >
      {({ values, item }) => (
        <>
          <Form.Dropdown title="Source" {...item("source")}>
            <Form.Dropdown.Item value="office" title="Documents" />
            <Form.Dropdown.Item value="images" title="Images" />
            <Form.Dropdown.Item value="url" title="Web Page" />
          </Form.Dropdown>
          {values.source === "images" && (
            <>
              <Form.Description text="All images go into one PDF, sorted by file name." />
              <Form.Dropdown title="Fit" {...item("fitOption")}>
                <Form.Dropdown.Item value="maintainAspectRatio" title="Keep Proportions" />
                <Form.Dropdown.Item value="fillPage" title="Fill the Page" />
                <Form.Dropdown.Item value="fitDocumentToImage" title="Page Size from Image" />
              </Form.Dropdown>
              <Form.Checkbox label="Rotate images to fit the page" {...item("autoRotate")} />
            </>
          )}
          {values.source === "url" && (
            <>
              <Form.TextField title="URL" placeholder="https://example.com" {...item("url")} />
              <Form.Description text="Saved in Downloads. Many servers disable this tool, Stirling Cloud included." />
            </>
          )}
        </>
      )}
    </ToolForm>
  );
}

function isWebUrl(value: string | undefined): boolean {
  return /^https?:\/\/\S+$/i.test(value?.trim() ?? "");
}
