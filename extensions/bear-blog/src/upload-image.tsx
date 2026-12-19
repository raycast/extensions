import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useState } from "react";
import { basename, extname } from "node:path";
import { bear } from "./connection";

const imageTypes: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
  ".heic": "image/heic",
  ".heif": "image/heif",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".tif": "image/tiff",
  ".tiff": "image/tiff",
};

type UploadValues = { files: string[]; raw: boolean };

export function UploadImage({ onUploaded }: { onUploaded: () => void }) {
  const [uploading, setUploading] = useState(false);
  const { handleSubmit, itemProps } = useForm<UploadValues>({
    initialValues: { files: [], raw: false },
    validation: {
      files: (files) => {
        if (!files?.length) return "Select an image to upload.";
        if (!imageTypes[extname(files[0]).toLowerCase()])
          return "Choose an image file.";
      },
    },
    onSubmit: submit,
  });
  async function submit({ files: [path], raw }: UploadValues) {
    if (uploading) return false;
    const type = imageTypes[extname(path).toLowerCase()];
    setUploading(true);
    try {
      const { openAsBlob } = await import("node:fs");
      const file = await openAsBlob(path, { type });
      const image = await bear().uploadImage(basename(path), file, raw);
      await showToast({
        style: Toast.Style.Success,
        title: "Image Uploaded",
        message: image.name,
      });
      onUploaded();
      return true;
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Upload Image" });
      return false;
    } finally {
      setUploading(false);
    }
  }
  return (
    <Form
      navigationTitle="Upload Image"
      isLoading={uploading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Upload Image"
            icon={Icon.Upload}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        {...itemProps.files}
        title="Image"
        allowMultipleSelection={false}
      />
      <Form.Checkbox
        {...itemProps.raw}
        title="Original"
        label="Keep original size and format"
      />
    </Form>
  );
}
