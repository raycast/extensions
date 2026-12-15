import { Form } from "@raycast/api";
import { ToolForm, type ToolValues } from "./components/ToolForm";
import { sanitize } from "./lib/tools";

interface Values extends ToolValues {
  removeJavaScript: boolean;
  removeEmbeddedFiles: boolean;
  removeMetadata: boolean;
  removeXMPMetadata: boolean;
  removeLinks: boolean;
  removeFonts: boolean;
}

export default function Command() {
  return (
    <ToolForm<Values>
      submitTitle="Sanitize PDF"
      progressTitle="Sanitizing PDF"
      initialValues={{
        removeJavaScript: true,
        removeEmbeddedFiles: true,
        removeMetadata: true,
        removeXMPMetadata: true,
        removeLinks: false,
        removeFonts: false,
      }}
      validate={(values) => ({
        removeJavaScript: Object.values(pickOptions(values)).some(Boolean) ? undefined : "Choose what to remove",
      })}
      buildRequests={(values) => values.files.map((file) => sanitize(file, pickOptions(values)))}
    >
      {({ item }) => (
        <>
          <Form.Checkbox title="Remove" label="JavaScript" {...item("removeJavaScript")} />
          <Form.Checkbox label="Embedded files" {...item("removeEmbeddedFiles")} />
          <Form.Checkbox label="Document metadata" {...item("removeMetadata")} />
          <Form.Checkbox label="XMP metadata" {...item("removeXMPMetadata")} />
          <Form.Checkbox label="Links" {...item("removeLinks")} />
          <Form.Checkbox label="Fonts" {...item("removeFonts")} />
        </>
      )}
    </ToolForm>
  );
}

function pickOptions(values: Values) {
  const { removeJavaScript, removeEmbeddedFiles, removeXMPMetadata, removeMetadata, removeLinks, removeFonts } = values;
  return { removeJavaScript, removeEmbeddedFiles, removeXMPMetadata, removeMetadata, removeLinks, removeFonts };
}
