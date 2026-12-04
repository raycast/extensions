import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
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

export function UploadImage({ onUploaded }: { onUploaded: () => void }) {
  const [error, setError] = useState<string>();
  const [uploading, setUploading] = useState(false);
  async function submit({ files, raw }: { files: string[]; raw: boolean }) {
    if (uploading) return;
    const path = files[0];
    const type = path && imageTypes[extname(path).toLowerCase()];
    if (!type) {
      setError(path ? "Choose an image file." : "Select an image to upload.");
      return;
    }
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
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Upload Image" });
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
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="files"
        title="Image"
        allowMultipleSelection={false}
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.Checkbox
        id="raw"
        title="Original"
        label="Keep original size and format"
        defaultValue={false}
      />
    </Form>
  );
}
