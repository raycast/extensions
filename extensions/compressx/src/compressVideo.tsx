import { Action, ActionPanel, Form, Icon, open, popToRoot, showToast, Toast } from "@raycast/api";
import { existsSync } from "fs";
import { useEffect, useState } from "react";
import { ComprestoApp, getComprestoApp, supportsRichOptions } from "./utils/checkInstall";
import { buildDeeplink } from "./utils/deeplink";
import { FileKind, getFileKind, getSelectedPaths, pluralize, SelectedFile } from "./utils/files";
import {
  AI_RENAMING_OPTIONS,
  AIRenamingChoice,
  CompressOptions,
  DOCUMENT_QUALITY_OPTIONS,
  GIF_DIMENSION_OPTIONS,
  GIF_FPS_OPTIONS,
  IMAGE_FORMAT_OPTIONS,
  IMAGE_SIZE_OPTIONS,
  loadOptions,
  Option,
  QUALITY_OPTIONS,
  saveOptions,
  TARGET_SIZE_OPTION,
  VIDEO_DIMENSION_OPTIONS,
  VIDEO_FORMAT_OPTIONS,
} from "./utils/options";
import {
  buildCompressParams,
  describeKinds,
  getVisibleSections,
  OptionErrors,
  Selection,
  validateOptions,
} from "./utils/params";
import { BUILT_IN_PRESETS, getSavedPresets, Preset } from "./utils/presets";

type Ready = {
  status: "ready";
  app: ComprestoApp;
  files: SelectedFile[];
  skippedCount: number;
  options: CompressOptions;
  savedPresets: Preset[];
};

type State =
  { status: "loading" } | { status: "notInstalled" } | { status: "nothingToCompress"; message: string } | Ready;

const KIND_LABELS: { kind: FileKind; singular: string }[] = [
  { kind: "video", singular: "video" },
  { kind: "image", singular: "image" },
  { kind: "gif", singular: "GIF" },
  { kind: "pdf", singular: "PDF" },
  { kind: "epub", singular: "EPUB" },
  { kind: "folder", singular: "folder" },
];

const FILE_NAME_FORMAT_INFO =
  "Added after the original name, for example _compressed. You can use {date}, {time}, {datetime}, {timestamp}, {quality} and {resolution}. Leave empty to use the app's setting.";

const describeSelection = (files: SelectedFile[], skippedCount: number): string => {
  const parts = KIND_LABELS.map(({ kind, singular }) => {
    const count = files.filter((file) => file.kind === kind).length;
    return count > 0 ? pluralize(count, singular) : undefined;
  }).filter((part): part is string => part !== undefined);

  const summary = `Selected ${parts.join(", ")}.`;
  if (skippedCount === 0) return summary;
  return `${summary} ${pluralize(skippedCount, "file")} that Compresto can't compress will be skipped.`;
};

const DropdownItems = ({ options }: { options: Option[] }) =>
  options.map((option) => <Form.Dropdown.Item key={option.value} value={option.value} title={option.title} />);

const NothingToCompress = ({ message }: { message: string }) => (
  <Form
    actions={
      <ActionPanel>
        <Action title="Close" icon={Icon.XMarkCircle} onAction={popToRoot} />
      </ActionPanel>
    }
  >
    <Form.Description title="Nothing to Compress" text={message} />
  </Form>
);

const NotInstalled = () => (
  <Form
    actions={
      <ActionPanel>
        <Action.OpenInBrowser title="Install Compresto" url="https://compresto.app" />
      </ActionPanel>
    }
  >
    <Form.Description text="Compresto is not installed. Install it from compresto.app to use this extension." />
  </Form>
);

const CUSTOM_PRESET = "custom";

const CompressForm = ({ app, files, skippedCount, options: savedOptions, savedPresets }: Omit<Ready, "status">) => {
  const selection: Selection = describeKinds(files.map((file) => file.kind));
  const [options, setOptions] = useState<CompressOptions>(() => ({
    ...savedOptions,
    // Target size only applies to videos and images, and needs a recent app.
    quality:
      savedOptions.quality === TARGET_SIZE_OPTION.value &&
      !(supportsRichOptions(app) && (selection.has("video") || selection.has("image")))
        ? "high"
        : savedOptions.quality,
    // Drop a preset that was deleted in the app, and an output folder that no longer exists.
    preset: [...BUILT_IN_PRESETS, ...savedPresets].some((preset) => preset.id === savedOptions.preset)
      ? savedOptions.preset
      : "",
    outputFolder: savedOptions.outputFolder && existsSync(savedOptions.outputFolder) ? savedOptions.outputFolder : "",
  }));
  const [removeInputFile, setRemoveInputFile] = useState(false);
  const [outputFileName, setOutputFileName] = useState("");
  const [errors, setErrors] = useState<OptionErrors>({});

  const visible = getVisibleSections(options, selection, app);
  const isSingleFile = files.length === 1 && files[0].kind !== "folder";

  const update =
    <K extends keyof CompressOptions>(key: K) =>
    (value: CompressOptions[K]) => {
      setOptions((current) => ({ ...current, [key]: value }));
      if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
    };

  const handleSubmit = async () => {
    const choices = { removeInputFile, outputFileName: isSingleFile ? outputFileName : undefined };
    const validationErrors = validateOptions(options, selection, app, choices);
    if (Object.values(validationErrors).some(Boolean)) {
      setErrors(validationErrors);
      await showToast({ style: Toast.Style.Failure, title: "Check the highlighted fields" });
      return;
    }

    const params = buildCompressParams(options, selection, app, choices);
    try {
      await open(
        buildDeeplink(
          "open",
          files.map((file) => file.path),
          params,
        ),
      );
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Could not open Compresto",
        message: error instanceof Error ? error.message : String(error),
      });
      return;
    }

    await saveOptions(options);
    await showToast({
      style: Toast.Style.Success,
      title: "Sent to Compresto",
      message: `Compressing ${pluralize(files.length, "item")}`,
    });
    await popToRoot();
  };

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Compress Files" icon={Icon.ArrowDownCircle} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text={describeSelection(files, skippedCount)} />

      {visible.rich && (
        <Form.Dropdown
          id="preset"
          title="Preset"
          info="A preset sets the quality, format and size for every file type. Choose Custom to set them here."
          value={options.preset || CUSTOM_PRESET}
          onChange={(value) => update("preset")(value === CUSTOM_PRESET ? "" : value)}
        >
          <Form.Dropdown.Item value={CUSTOM_PRESET} title="Custom" />
          <Form.Dropdown.Section title="Built In">
            <DropdownItems options={BUILT_IN_PRESETS.map((preset) => ({ title: preset.name, value: preset.id }))} />
          </Form.Dropdown.Section>
          {savedPresets.length > 0 && (
            <Form.Dropdown.Section title="Your Presets">
              <DropdownItems options={savedPresets.map((preset) => ({ title: preset.name, value: preset.id }))} />
            </Form.Dropdown.Section>
          )}
        </Form.Dropdown>
      )}

      {visible.quality && (
        <Form.Dropdown
          id="quality"
          title="Quality"
          info="Used for videos, images and GIFs"
          value={options.quality}
          onChange={update("quality")}
        >
          <DropdownItems
            options={visible.targetSizeAllowed ? [...QUALITY_OPTIONS, TARGET_SIZE_OPTION] : QUALITY_OPTIONS}
          />
        </Form.Dropdown>
      )}
      {visible.videoTargetSize && (
        <Form.TextField
          id="videoTargetSize"
          title="Video Target Size"
          placeholder="8 MB"
          info="Sizes without a unit are in MB"
          value={options.videoTargetSize}
          error={errors.videoTargetSize}
          onChange={update("videoTargetSize")}
        />
      )}
      {visible.imageTargetSize && (
        <Form.TextField
          id="imageTargetSize"
          title="Image Target Size"
          placeholder="200 KB"
          info="Sizes without a unit are in KB. Images compressed to a target size are saved as JPG."
          value={options.imageTargetSize}
          error={errors.imageTargetSize}
          onChange={update("imageTargetSize")}
        />
      )}

      {visible.video && (
        <>
          <Form.Separator />
          <Form.Dropdown
            id="videoFormat"
            title="Video Format"
            value={options.videoFormat}
            onChange={update("videoFormat")}
          >
            <DropdownItems options={VIDEO_FORMAT_OPTIONS} />
          </Form.Dropdown>
        </>
      )}
      {visible.gifFps && (
        <Form.Dropdown id="gifFps" title="GIF Frame Rate" value={options.gifFps} onChange={update("gifFps")}>
          <DropdownItems options={GIF_FPS_OPTIONS} />
        </Form.Dropdown>
      )}
      {visible.videoDimension && (
        <Form.Dropdown
          id="videoDimension"
          title="Video Size"
          value={options.videoDimension}
          onChange={update("videoDimension")}
        >
          <DropdownItems options={VIDEO_DIMENSION_OPTIONS} />
        </Form.Dropdown>
      )}
      {visible.videoDimensionValue && (
        <Form.TextField
          id="videoDimensionValue"
          title="Video Size (px)"
          placeholder="1920"
          value={options.videoDimensionValue}
          error={errors.videoDimensionValue}
          onChange={update("videoDimensionValue")}
        />
      )}
      {visible.removeAudio && (
        <Form.Checkbox
          id="removeAudio"
          label="Remove audio"
          value={options.removeAudio}
          onChange={update("removeAudio")}
        />
      )}
      {visible.preserveTransparency && (
        <Form.Checkbox
          id="preserveTransparency"
          label="Keep transparency"
          info="Only applies to videos that have a transparent background"
          value={options.preserveTransparency}
          onChange={update("preserveTransparency")}
        />
      )}

      {visible.image && (
        <>
          <Form.Separator />
          <Form.Dropdown
            id="imageFormat"
            title="Image Format"
            value={options.imageFormat}
            onChange={update("imageFormat")}
          >
            <DropdownItems options={IMAGE_FORMAT_OPTIONS} />
          </Form.Dropdown>
        </>
      )}
      {visible.imageSize && (
        <Form.Dropdown id="imageSize" title="Image Size" value={options.imageSize} onChange={update("imageSize")}>
          <DropdownItems options={IMAGE_SIZE_OPTIONS} />
        </Form.Dropdown>
      )}
      {visible.imageSizeValue && (
        <Form.TextField
          id="imageSizeValue"
          title={options.imageSize === "percentage" ? "Image Size (%)" : "Image Size (px)"}
          placeholder={options.imageSize === "percentage" ? "50" : "1920"}
          value={options.imageSizeValue}
          error={errors.imageSizeValue}
          onChange={update("imageSizeValue")}
        />
      )}

      {visible.gifDimension && (
        <Form.Dropdown
          id="gifDimension"
          title="GIF Size"
          value={options.gifDimension}
          onChange={update("gifDimension")}
        >
          <DropdownItems options={GIF_DIMENSION_OPTIONS} />
        </Form.Dropdown>
      )}
      {visible.gifDimensionValue && (
        <Form.TextField
          id="gifDimensionValue"
          title={options.gifDimension === "percentage" ? "GIF Size (%)" : "GIF Width (px)"}
          placeholder={options.gifDimension === "percentage" ? "50" : "640"}
          value={options.gifDimensionValue}
          error={errors.gifDimensionValue}
          onChange={update("gifDimensionValue")}
        />
      )}

      {visible.pdf && (
        <Form.Dropdown id="pdfQuality" title="PDF Quality" value={options.pdfQuality} onChange={update("pdfQuality")}>
          <DropdownItems options={DOCUMENT_QUALITY_OPTIONS} />
        </Form.Dropdown>
      )}
      {visible.epub && (
        <Form.Dropdown
          id="epubQuality"
          title="EPUB Quality"
          value={options.epubQuality}
          onChange={update("epubQuality")}
        >
          <DropdownItems options={DOCUMENT_QUALITY_OPTIONS} />
        </Form.Dropdown>
      )}

      <Form.Separator />
      {selection.hasFolder && (
        <Form.Checkbox
          id="includeSubfolders"
          label="Include files in subfolders"
          value={options.includeSubfolders}
          onChange={update("includeSubfolders")}
        />
      )}
      <Form.FilePicker
        id="outputFolder"
        title="Output Folder"
        info="Leave empty to save next to the original files. The folder must be inside your home folder."
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
        value={options.outputFolder ? [options.outputFolder] : []}
        error={errors.outputFolder}
        onChange={(folders) => update("outputFolder")(folders[0] ?? "")}
      />
      {isSingleFile ? (
        <Form.TextField
          id="outputFileName"
          title="File Name"
          placeholder="Leave empty to name it automatically"
          info="The name of the compressed file, without its extension"
          value={outputFileName}
          error={errors.outputFileName}
          onChange={(value) => {
            setOutputFileName(value);
            if (errors.outputFileName) setErrors((current) => ({ ...current, outputFileName: undefined }));
          }}
        />
      ) : (
        <Form.TextField
          id="fileNameFormat"
          title="File Name Format"
          placeholder="Use the app's setting"
          info={FILE_NAME_FORMAT_INFO}
          value={options.fileNameFormat}
          onChange={update("fileNameFormat")}
        />
      )}
      {visible.aiRenaming && (
        <Form.Dropdown
          id="aiRenaming"
          title="AI Renaming"
          info="Renames compressed images with AI. Turning it on needs an AI provider set up in Compresto's settings."
          value={options.aiRenaming}
          onChange={(value) => update("aiRenaming")(value as AIRenamingChoice)}
        >
          <DropdownItems options={AI_RENAMING_OPTIONS} />
        </Form.Dropdown>
      )}
      <Form.Checkbox
        id="removeInputFile"
        label="Move original files to the Trash"
        info="Compresto moves each original to the Trash after compressing it. This choice is not remembered."
        value={removeInputFile}
        onChange={setRemoveInputFile}
      />

      {!supportsRichOptions(app) && (
        <Form.Description
          title="More Options"
          text="Update Compresto to the latest version to use presets, resizing, target file sizes, GIF frame rate, transparency and AI renaming here."
        />
      )}
    </Form>
  );
};

export default function Command() {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    const load = async () => {
      const [app, paths, options] = await Promise.all([getComprestoApp(), getSelectedPaths(), loadOptions()]);

      if (!app) {
        setState({ status: "notInstalled" });
        return;
      }
      if (paths.length === 0) {
        setState({
          status: "nothingToCompress",
          message: "Select files or folders in Finder, then run Compress Files again.",
        });
        return;
      }

      const selected = paths.map((filePath) => ({ path: filePath, kind: getFileKind(filePath) }));
      const files = selected.filter((file) => file.kind !== "unsupported");
      if (files.length === 0) {
        setState({
          status: "nothingToCompress",
          message: "Compresto can't compress the selected files. It supports videos, images, GIFs, PDFs and EPUBs.",
        });
        return;
      }

      const savedPresets = supportsRichOptions(app) ? await getSavedPresets(app.bundleIds) : [];
      setState({
        status: "ready",
        app,
        files,
        skippedCount: selected.length - files.length,
        options,
        savedPresets,
      });
    };

    load();
  }, []);

  if (state.status === "loading") return <Form isLoading />;
  if (state.status === "notInstalled") return <NotInstalled />;
  if (state.status === "nothingToCompress") return <NothingToCompress message={state.message} />;
  return <CompressForm {...state} />;
}
