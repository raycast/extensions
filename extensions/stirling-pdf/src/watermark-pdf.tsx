import { Form } from "@raycast/api";
import { ToolForm, type ToolValues } from "./components/ToolForm";
import { filterFiles } from "./lib/finder";
import { watermarkImage, watermarkText } from "./lib/tools";

const IMAGE_TYPES = [".png", ".jpg", ".jpeg"];

interface Values extends ToolValues {
  type: string;
  text: string;
  image: string[];
  size: string;
  rotation: string;
  opacity: string;
  color: string;
  flatten: boolean;
}

export default function Command() {
  return (
    <ToolForm<Values>
      submitTitle="Add Watermark"
      progressTitle="Adding watermark"
      initialValues={{
        type: "text",
        text: "",
        image: [],
        size: "40",
        rotation: "45",
        opacity: "0.3",
        color: "#808080",
        flatten: false,
      }}
      validate={(values) => ({
        text: values.type === "text" && !values.text.trim() ? "Enter a text" : undefined,
        image:
          values.type === "image" && filterFiles(values.image ?? [], IMAGE_TYPES).length !== 1
            ? "Choose an image"
            : undefined,
        size: /^\d+(\.\d+)?$/.test(values.size.trim()) && Number(values.size) > 0 ? undefined : "Enter a size",
        color: values.type === "text" && !/^#[0-9a-f]{6}$/i.test(values.color.trim()) ? "Example: #808080" : undefined,
      })}
      buildRequests={(values) => {
        const common = { rotation: Number(values.rotation), opacity: Number(values.opacity), flatten: values.flatten };
        return values.files.map((file) =>
          values.type === "image"
            ? watermarkImage(file, { ...common, image: values.image[0], height: Number(values.size) })
            : watermarkText(file, {
                ...common,
                text: values.text.trim(),
                fontSize: Number(values.size),
                color: values.color.trim(),
              }),
        );
      }}
    >
      {({ values, item }) => (
        <>
          <Form.Dropdown title="Watermark" {...item("type")}>
            <Form.Dropdown.Item value="text" title="Text" />
            <Form.Dropdown.Item value="image" title="Image" />
          </Form.Dropdown>
          {values.type === "text" ? (
            <>
              <Form.TextField title="Text" placeholder="CONFIDENTIAL" {...item("text")} />
              <Form.TextField title="Font Size" placeholder="40" {...item("size")} />
              <Form.TextField title="Color" placeholder="#808080" {...item("color")} />
            </>
          ) : (
            <>
              <Form.FilePicker
                title="Image"
                allowMultipleSelection={false}
                canChooseDirectories={false}
                {...item("image")}
              />
              <Form.TextField title="Image Height" placeholder="40" info="In points." {...item("size")} />
            </>
          )}
          <Form.Dropdown title="Rotation" {...item("rotation")}>
            <Form.Dropdown.Item value="0" title="0°" />
            <Form.Dropdown.Item value="45" title="45°" />
            <Form.Dropdown.Item value="90" title="90°" />
          </Form.Dropdown>
          <Form.Dropdown title="Opacity" {...item("opacity")}>
            <Form.Dropdown.Item value="0.15" title="15%" />
            <Form.Dropdown.Item value="0.3" title="30%" />
            <Form.Dropdown.Item value="0.5" title="50%" />
            <Form.Dropdown.Item value="0.8" title="80%" />
          </Form.Dropdown>
          <Form.Checkbox
            label="Convert pages to images"
            info="Makes the watermark hard to remove. Text in the result is no longer selectable."
            {...item("flatten")}
          />
        </>
      )}
    </ToolForm>
  );
}
