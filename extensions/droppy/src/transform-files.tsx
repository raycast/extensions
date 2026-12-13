import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  Image,
  Keyboard,
  List,
  open,
  showInFinder,
  useNavigation,
} from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { useMemo, useRef } from "react";
import { addPathsToDroppy, selectedFinderPaths } from "./add-to-shelf";
import { DroppyGate } from "./components/DroppyGate";
import { asDroppyError, openDroppy, openDroppyLink, tool } from "./lib/droppy";
import { withToast } from "./lib/feedback";
import { formatBytes, plural } from "./lib/format";
import { useDroppyTool } from "./lib/hooks";
import { DroppyIcon, Glyph, tinted } from "./lib/theme";

// MARK: - Droppy's shapes (TransformMCPCapability.swift)

type FileKind = "image" | "video" | "audio" | "pdf" | "document" | "archive" | "other";

type OptionSchema = {
  type?: "string" | "number" | "integer" | "boolean";
  description?: string;
  enum?: Array<string | number>;
  minimum?: number;
  maximum?: number;
  default?: string | number | boolean;
};

type TransformOperationInfo = {
  operation: string;
  description: string;
  options: string[];
  combines_files: boolean;
};

type TransformPreset = {
  id: string;
  name: string;
  operation: string;
  built_in: boolean;
  options: Record<string, unknown>;
};

type TransformTool = { name: string; installed: boolean; used_for: string };

type TransformOptionsResult = {
  files?: Array<{ path: string; kind: FileKind; size_bytes: number | null; opens_without_ffmpeg: boolean }>;
  operations?: TransformOperationInfo[];
  options?: Record<string, OptionSchema>;
  document_formats?: string[];
  presets?: TransformPreset[];
  tools?: TransformTool[];
  missing_tools?: string[];
};

type TransformOutput = { path: string; size_bytes: number | null };

type TransformJob = {
  sources: string[];
  input_bytes: number;
  outputs?: TransformOutput[];
  output_bytes?: number;
  saved_percent?: number;
  error?: string;
};

type TransformFilesResult = {
  operation: string;
  preset?: string;
  results: TransformJob[];
  succeeded: number;
  failed: number;
  input_bytes?: number;
  output_bytes?: number;
};

/** Transform can run for minutes on big videos; Droppy allows 900 seconds. */
const TRANSFORM_TIMEOUT_MS = 905_000;

// MARK: - Names

const OPERATIONS: Record<string, { title: string; working: string; icon: Image.Source }> = {
  compress: { title: "Compress", working: "Compressing", icon: Icon.ArrowsContract },
  convert: { title: "Convert", working: "Converting", icon: Icon.TwoArrowsClockwise },
  resize: { title: "Resize", working: "Resizing", icon: Icon.Maximize },
  removeBackground: { title: "Remove Background", working: "Removing Background from", icon: Icon.Eraser },
  rotate: { title: "Rotate", working: "Rotating", icon: Icon.RotateClockwise },
  removeMetadata: { title: "Remove Metadata", working: "Removing Metadata from", icon: Icon.Shield },
  trim: { title: "Trim", working: "Trimming", icon: Icon.Crop },
  makeGIF: { title: "Make GIF", working: "Making a GIF of", icon: Icon.FilmStrip },
  extractAudio: { title: "Extract Audio", working: "Extracting Audio from", icon: Icon.Waveform },
  removeAudio: { title: "Remove Audio", working: "Removing Audio from", icon: Icon.SpeakerOff },
  frameRate: { title: "Change Frame Rate", working: "Changing the Frame Rate of", icon: Icon.Gauge },
  combinePDF: { title: "Combine into PDF", working: "Combining", icon: Icon.Layers },
  splitPDF: { title: "Split PDF Pages", working: "Splitting", icon: Icon.Document },
  extract: { title: "Extract Archive", working: "Unpacking", icon: Icon.Folder },
  zip: { title: "Zip", working: "Zipping", icon: Icon.Box },
};

function operationInfo(operation: string) {
  return OPERATIONS[operation] ?? { title: humanize(operation), working: "Transforming", icon: Icon.Wand };
}

const OPTION_TITLES: Record<string, string> = {
  compress_mode: "Compress By",
  image_quality: "Image Quality",
  compress_image_format: "Image Format",
  compress_max_long_edge: "Longest Side (px)",
  compress_removes_metadata: "Metadata",
  video_quality: "Video Quality",
  pdf_quality: "PDF Quality",
  target_size_mb: "Target Size (MB)",
  image_format: "Image Format",
  video_format: "Video Format",
  audio_format: "Audio Format",
  pdf_page_format: "Page Format",
  document_format: "Document Format",
  resize_mode: "Resize By",
  resize_long_edge: "Longest Side (px)",
  resize_percent: "Percentage",
  video_height: "Video Height",
  rotation: "Rotation",
  trim_start: "Start (Seconds)",
  trim_end: "End (Seconds)",
  gif_width: "Width (px)",
  gif_frames_per_second: "Frames per Second",
  frame_rate: "Frame Rate (fps)",
  archive_name: "Archive Name",
};

const VALUE_TITLES: Record<string, string> = {
  quality: "Quality",
  targetSize: "File Size",
  automatic: "Automatic",
  mostCompatible: "Most Compatible",
  smaller: "Smaller",
  balanced: "Balanced",
  high: "High Quality",
  mp4: "MP4 (H.264)",
  hevc: "MP4 (HEVC)",
  mov: "MOV",
  longEdge: "Longest Side",
  percent: "Percentage",
  left: "Turn Left",
  right: "Turn Right",
  upsideDown: "Upside Down",
  flipHorizontal: "Flip Horizontally",
  flipVertical: "Flip Vertically",
  jpeg: "JPEG",
  webp: "WebP",
};

function humanize(value: string): string {
  const spaced = value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function valueTitle(option: string, value: string | number): string {
  if (option === "video_height") return `${value}p`;
  const text = String(value);
  if (VALUE_TITLES[text]) return VALUE_TITLES[text];
  // Formats: png, heic, mp3, docx and the like.
  if (/^[a-z0-9]{2,5}$/.test(text)) return text.toUpperCase();
  return humanize(text);
}

const KIND_NOUNS: Record<FileKind, [string, string]> = {
  image: ["image", "images"],
  video: ["video", "videos"],
  audio: ["audio file", "audio files"],
  pdf: ["PDF", "PDFs"],
  document: ["document", "documents"],
  archive: ["archive", "archives"],
  other: ["file", "files"],
};

/** "3 Images", "1 PDF", "4 Files": Title Case, for a section title. */
function describeFiles(kinds: FileKind[], count: number): string {
  const unique = [...new Set(kinds)];
  const [one, many] = unique.length === 1 ? KIND_NOUNS[unique[0]] : KIND_NOUNS.other;
  const noun = count === 1 ? one : many;
  return `${count} ${noun.charAt(0).toUpperCase()}${noun.slice(1)}`;
}

function fileName(filePath: string): string {
  return filePath.split("/").filter(Boolean).pop() ?? filePath;
}

/** A real thumbnail for images, the Finder icon for everything else. */
export function fileImage(filePath: string, kind?: string): Image.ImageLike {
  if (kind === "image" && !/\.(heic|tiff?|svg|psd|raw|dng|cr2|nef)$/i.test(filePath)) return { source: filePath };
  return { fileIcon: filePath };
}

// MARK: - Which options a form shows

/** Options that only matter for some kinds of file, so Convert on images never asks about video. */
const OPTION_KINDS: Record<string, FileKind[]> = {
  image_quality: ["image"],
  compress_image_format: ["image"],
  compress_max_long_edge: ["image"],
  compress_removes_metadata: ["image"],
  video_quality: ["video"],
  pdf_quality: ["pdf"],
  image_format: ["image"],
  video_format: ["video"],
  pdf_page_format: ["pdf"],
  document_format: ["document"],
  resize_mode: ["image"],
  resize_long_edge: ["image"],
  resize_percent: ["image"],
  video_height: ["video"],
};

function relevantOptions(operation: TransformOperationInfo, kinds: FileKind[]): string[] {
  if (!["compress", "convert", "resize"].includes(operation.operation)) return operation.options;
  const present = new Set(kinds);
  const fitting = operation.options.filter((name) => {
    if (name === "audio_format") return present.has("audio");
    const only = OPTION_KINDS[name];
    return !only || only.some((kind) => present.has(kind));
  });
  return fitting.length > 0 ? fitting : operation.options;
}

type FormValue = string | boolean;

/** Whether a field shows, given the choices made in the form so far. */
function isShown(name: string, values: Record<string, FormValue>): boolean {
  const mode = values.compress_mode;
  if (mode !== undefined) {
    if (name === "target_size_mb") return mode === "targetSize";
    if (["image_quality", "video_quality", "pdf_quality"].includes(name)) return mode !== "targetSize";
  }
  const resizeMode = values.resize_mode;
  if (resizeMode !== undefined) {
    if (name === "resize_long_edge") return resizeMode === "longEdge";
    if (name === "resize_percent") return resizeMode === "percent";
  }
  return true;
}

function choicesFor(
  name: string,
  schema: OptionSchema,
  data: TransformOptionsResult,
  kinds: FileKind[],
): Array<string | number> | undefined {
  if (name === "document_format" && data.document_formats && data.document_formats.length > 0) {
    return data.document_formats;
  }
  if (name === "rotation" && schema.enum && !kinds.includes("image")) {
    // Videos and PDF pages only turn.
    return schema.enum.filter((value) => value === "left" || value === "right" || value === "upsideDown");
  }
  return schema.enum;
}

function placeholderFor(schema: OptionSchema): string {
  const { minimum, maximum } = schema;
  if (minimum !== undefined && maximum !== undefined) return `${minimum} to ${maximum}`;
  if (minimum !== undefined) return `${minimum} or more`;
  if (schema.type === "string") return "Leave empty for the default";
  return "A number";
}

function initialValue(schema: OptionSchema, choices?: Array<string | number>): FormValue {
  if (schema.type === "boolean") return schema.default === true;
  const fallback = schema.default ?? "";
  if (choices && choices.length > 0) {
    return choices.map(String).includes(String(fallback)) ? String(fallback) : String(choices[0]);
  }
  return String(fallback);
}

function validateNumber(schema: OptionSchema, raw: string): string | undefined {
  const text = raw.trim();
  if (!text) return "Enter a number";
  const value = Number(text);
  if (!Number.isFinite(value)) return "Enter a number";
  if (schema.type === "integer" && !Number.isInteger(value)) return "Enter a whole number";
  if (schema.minimum !== undefined && value < schema.minimum) return `At least ${schema.minimum}`;
  if (schema.maximum !== undefined && value > schema.maximum) return `At most ${schema.maximum}`;
  return undefined;
}

// MARK: - Running

type RunRequest = { paths: string[]; operation?: string; preset?: string; options?: Record<string, unknown> };

async function runTransform(request: RunRequest, title: string, asksInDroppy: boolean) {
  const count = request.paths.length;
  return withToast<TransformFilesResult>(
    {
      working: `${title} ${plural(count, "File")}`,
      done: (result) =>
        result.failed > 0 ? `${result.succeeded} of ${result.succeeded + result.failed} Done` : "Transform Finished",
      asksInDroppy,
    },
    () => {
      const args: Record<string, unknown> = { paths: request.paths };
      if (request.preset) args.preset = request.preset;
      else args.operation = request.operation;
      if (request.options && Object.keys(request.options).length > 0) args.options = request.options;
      return tool<TransformFilesResult>("transform_files", args, { timeoutMs: TRANSFORM_TIMEOUT_MS });
    },
  );
}

function useRunner(paths: string[], heldByDroppy: boolean) {
  const { push } = useNavigation();
  return async (request: Omit<RunRequest, "paths">, label: string, working: string) => {
    const result = await runTransform({ ...request, paths }, working, !heldByDroppy);
    if (result) push(<TransformResults result={result} title={label} />);
  };
}

// MARK: - The command

export default function Command() {
  const { data: paths, isLoading, revalidate } = usePromise(selectedFinderPaths);
  if (isLoading || paths === undefined) return <List isLoading searchBarPlaceholder="Search operations" />;
  if (paths.length === 0) {
    return (
      <List searchBarPlaceholder="Search operations">
        <List.EmptyView
          icon={DroppyIcon}
          title="Select Files in Finder"
          description="Select the files to transform in Finder, then open this command again."
          actions={
            <ActionPanel>
              <Action title="Check Finder Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Droppy" icon={DroppyIcon} onAction={() => openDroppy()} />
            </ActionPanel>
          }
        />
      </List>
    );
  }
  return <TransformFiles paths={paths} origin="Finder" />;
}

/**
 * The Transform list for given files, gated on the Transform permission.
 * Browse Shelf pushes it with `origin="Shelf"`: files Droppy already holds,
 * which Droppy transforms without asking.
 */
export function TransformFiles({ paths, origin }: { paths: string[]; origin: "Finder" | "Shelf" | "File Tray" }) {
  return (
    <DroppyGate scopes={["transform"]} kind="list">
      <TransformList paths={paths} origin={origin} />
    </DroppyGate>
  );
}

function TransformList({ paths, origin }: { paths: string[]; origin: "Finder" | "Shelf" | "File Tray" }) {
  const args = useMemo(() => ({ paths }), [paths]);
  const { data, isLoading, error, revalidate } = useDroppyTool<TransformOptionsResult>("transform_options", args);
  const held = origin !== "Finder";
  const run = useRunner(paths, held);

  const files = data?.files ?? [];
  const kinds = files.map((file) => file.kind);
  const kindByPath = new Map(files.map((file) => [file.path, file.kind] as const));
  const operations = data?.operations ?? [];
  const presets = data?.presets ?? [];
  const missing = (data?.missing_tools ?? [])
    .map(
      (name) => data?.tools?.find((candidate) => candidate.name === name) ?? { name, installed: false, used_for: "" },
    )
    .filter((candidate) => !candidate.installed);
  const header = data
    ? `${describeFiles(kinds, files.length || paths.length)} from ${origin}`
    : `${plural(paths.length, "File")} from ${origin}`;

  /**
   * Opening in Droppy and refreshing, after `lead` actions of a row's own.
   * Raycast binds Return and Command-Return to the first two actions, so an
   * action in those slots takes no shortcut of its own.
   */
  const commonActions = (lead: number) => (
    <ActionPanel.Section>
      <Action
        title="Open in Droppy Transform"
        icon={DroppyIcon}
        shortcut={lead >= 2 ? Keyboard.Shortcut.Common.Open : undefined}
        onAction={() => openDroppyLink("transform", { path: paths })}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={lead >= 1 ? Keyboard.Shortcut.Common.Refresh : undefined}
        onAction={revalidate}
      />
    </ActionPanel.Section>
  );

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search operations and presets">
      {!data && error ? (
        <List.Section title="Operations">
          <List.Item
            id="load-failed"
            icon={Glyph.warning}
            title="Couldn't Load the Operations"
            subtitle={asDroppyError(error).message}
            actions={
              <ActionPanel>
                <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
                <Action
                  title="Open in Droppy Transform"
                  icon={DroppyIcon}
                  onAction={() => openDroppyLink("transform", { path: paths })}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      ) : null}

      {data && operations.length === 0 && presets.length === 0 ? (
        <List.Section title="Operations">
          <List.Item
            id="nothing-applies"
            icon={Glyph.warning}
            title="Nothing Applies to These Files"
            subtitle="No operation works on them together, or the ones that do are off in Droppy Settings, Transform"
            actions={<ActionPanel>{commonActions(0)}</ActionPanel>}
          />
        </List.Section>
      ) : null}

      {missing.length > 0 ? (
        <List.Section title="Needs Installing">
          {missing.map((missingTool) => (
            <List.Item
              key={missingTool.name}
              id={`missing-${missingTool.name}`}
              icon={Glyph.warning}
              title={`Install ${toolTitle(missingTool.name)}`}
              subtitle={missingTool.used_for}
              accessories={[
                {
                  text: { value: "Not installed", color: Color.Orange },
                  tooltip: "Install it in Droppy Settings, Transform",
                },
              ]}
              actions={
                <ActionPanel>
                  <Action title="Open Droppy" icon={DroppyIcon} onAction={() => openDroppy()} />
                  {commonActions(1)}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}

      {presets.length > 0 ? (
        <List.Section title="Presets">
          {presets.map((preset) => {
            const info = operationInfo(preset.operation);
            return (
              <List.Item
                key={preset.id}
                id={`preset-${preset.id}`}
                icon={tinted(Icon.Stars)}
                title={preset.name}
                subtitle={info.title}
                keywords={[info.title, preset.operation]}
                accessories={preset.built_in ? [{ tag: "Built-In", tooltip: "One of Transform's own presets" }] : []}
                actions={
                  <ActionPanel>
                    <Action
                      title="Run Preset"
                      icon={Icon.Play}
                      onAction={() => run({ preset: preset.id }, preset.name, info.working)}
                    />
                    {commonActions(1)}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ) : null}

      {operations.length > 0 ? (
        <List.Section title="Operations">
          {operations.map((operation) => {
            const info = operationInfo(operation.operation);
            const fields = relevantOptions(operation, kinds).filter((name) => data?.options?.[name]);
            // The first or second action, so Return or Command-Return runs it without a shortcut of its own.
            const runDefaults = (
              <Action
                title={fields.length > 0 ? "Run with Defaults" : info.title}
                icon={Icon.Play}
                onAction={() => run({ operation: operation.operation }, info.title, info.working)}
              />
            );
            return (
              <List.Item
                key={operation.operation}
                id={operation.operation}
                icon={tinted(info.icon)}
                title={info.title}
                subtitle={operation.description}
                keywords={[operation.operation]}
                accessories={
                  operation.combines_files && paths.length > 1
                    ? [{ icon: Icon.Layers, tooltip: "Makes one result from all files" }]
                    : fields.length > 0
                      ? [{ icon: Icon.Gear, tooltip: "Has options" }]
                      : []
                }
                actions={
                  <ActionPanel>
                    {fields.length > 0 ? (
                      <Action.Push
                        title="Choose Options…"
                        icon={Icon.Gear}
                        target={
                          <TransformOptionsForm
                            paths={paths}
                            held={held}
                            operation={operation}
                            fields={fields}
                            data={data!}
                            kinds={kinds}
                          />
                        }
                      />
                    ) : null}
                    {runDefaults}
                    {commonActions(fields.length > 0 ? 2 : 1)}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ) : null}

      <List.Section title={header}>
        {paths.map((filePath) => {
          const file = files.find((entry) => entry.path === filePath);
          const kind = kindByPath.get(filePath);
          return (
            <List.Item
              key={filePath}
              id={`file-${filePath}`}
              icon={fileImage(filePath, kind)}
              title={fileName(filePath)}
              subtitle={kind ? humanize(kind === "pdf" ? "PDF" : kind) : undefined}
              accessories={file?.size_bytes ? [{ text: formatBytes(file.size_bytes) }] : []}
              quickLook={{ path: filePath, name: fileName(filePath) }}
              actions={
                <ActionPanel>
                  <Action.ShowInFinder path={filePath} />
                  <Action.Open title="Open" target={filePath} />
                  <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
                  {commonActions(3)}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}

function toolTitle(name: string): string {
  if (name === "ffmpeg") return "FFmpeg";
  if (name === "ghostscript") return "Ghostscript";
  return name;
}

// MARK: - Options form

function TransformOptionsForm({
  paths,
  held,
  operation,
  fields,
  data,
  kinds,
}: {
  paths: string[];
  held: boolean;
  operation: TransformOperationInfo;
  fields: string[];
  data: TransformOptionsResult;
  kinds: FileKind[];
}) {
  const info = operationInfo(operation.operation);
  const run = useRunner(paths, held);
  const schemas = data.options ?? {};
  const choices = useMemo(
    () => Object.fromEntries(fields.map((name) => [name, choicesFor(name, schemas[name], data, kinds)])),
    [fields, schemas, data, kinds],
  );
  /** Numbers typed by hand, rather than picked from a list or ticked. */
  const isTypedNumber = (name: string) => {
    const schema = schemas[name];
    return (schema.type === "integer" || schema.type === "number") && !choices[name]?.length;
  };

  const initialValues = useMemo(
    () => Object.fromEntries(fields.map((name) => [name, initialValue(schemas[name], choices[name])])),
    [fields, schemas, choices],
  );
  // The form's current values, for rules that skip a field the form hides.
  const shownValues = useRef<Record<string, FormValue>>(initialValues);

  const { handleSubmit, itemProps, values, setValidationError } = useForm<Record<string, FormValue>>({
    initialValues,
    // Only the fields on screen are checked: a hidden field is not sent.
    validation: Object.fromEntries(
      fields
        .filter(isTypedNumber)
        .map((name) => [
          name,
          (value?: FormValue) =>
            isShown(name, shownValues.current) ? validateNumber(schemas[name], String(value ?? "")) : undefined,
        ]),
    ),
    async onSubmit(submitted) {
      const options: Record<string, unknown> = {};
      for (const name of fields.filter((field) => isShown(field, submitted))) {
        const schema = schemas[name];
        const value = submitted[name];
        if (schema.type === "boolean") {
          options[name] = value === true;
        } else if (choices[name]?.length) {
          options[name] = schema.type === "integer" || schema.type === "number" ? Number(value) : value;
        } else if (isTypedNumber(name)) {
          options[name] = Number(String(value).trim());
        } else {
          const text = String(value ?? "").trim();
          if (text) options[name] = text;
        }
      }
      if (
        typeof options.trim_end === "number" &&
        typeof options.trim_start === "number" &&
        options.trim_end > 0 &&
        options.trim_end <= options.trim_start
      ) {
        // A rule across two fields, so it is checked here rather than in either field's own rule.
        setValidationError("trim_end", "Must be after the start, or 0 for the end");
        return false;
      }
      await run({ operation: operation.operation, options }, info.title, info.working);
    },
  });
  shownValues.current = values;

  const visible = fields.filter((name) => isShown(name, values));

  return (
    <Form
      navigationTitle={info.title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={info.title} icon={Icon.Play} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title={info.title} text={`${operation.description}\n${describeFiles(kinds, paths.length)}`} />
      {visible.map((name) => {
        const schema = schemas[name];
        const title = OPTION_TITLES[name] ?? humanize(name);
        const field = itemProps[name];
        if (schema.type === "boolean") {
          return (
            <Form.Checkbox
              key={name}
              id={name}
              title={title}
              label={name === "compress_removes_metadata" ? "Remove location and camera details" : humanize(name)}
              info={schema.description}
              value={field.value === true}
              error={field.error}
              onChange={field.onChange}
            />
          );
        }
        const list = choices[name];
        if (list && list.length > 0) {
          return (
            <Form.Dropdown
              key={name}
              id={name}
              title={title}
              info={schema.description}
              value={String(field.value)}
              error={field.error}
              onChange={field.onChange}
            >
              {list.map((choice) => (
                <Form.Dropdown.Item key={String(choice)} value={String(choice)} title={valueTitle(name, choice)} />
              ))}
            </Form.Dropdown>
          );
        }
        return (
          <Form.TextField
            key={name}
            id={name}
            title={title}
            placeholder={placeholderFor(schema)}
            info={schema.description}
            value={String(field.value ?? "")}
            error={field.error}
            onChange={field.onChange}
            onBlur={field.onBlur}
          />
        );
      })}
    </Form>
  );
}

// MARK: - Results

function TransformResults({ result, title }: { result: TransformFilesResult; title: string }) {
  const outputs = result.results.flatMap((job) => (job.outputs ?? []).map((output) => ({ ...output, job })));
  const failures = result.results.filter((job) => job.error);
  const allPaths = outputs.map((output) => output.path);
  const isCompress = result.operation === "compress";

  return (
    <List navigationTitle={result.preset ?? title} searchBarPlaceholder="Search results">
      {outputs.length === 0 && failures.length === 0 ? (
        <List.EmptyView icon={DroppyIcon} title="No Results" description="Transform finished without new files." />
      ) : null}
      {outputs.length > 0 ? (
        <List.Section title={plural(outputs.length, "Result")} subtitle={compressSummary(result)}>
          {outputs.map((output) => {
            const saved = output.job.saved_percent;
            const accessories: List.Item.Accessory[] = [];
            if (isCompress && saved !== undefined && output.job.outputs?.length === 1) {
              accessories.push({
                tag: {
                  value: saved >= 0 ? `${Math.round(saved)}% smaller` : `${Math.round(-saved)}% larger`,
                  color: saved > 0 ? Color.Green : Color.Orange,
                },
                tooltip: `${formatBytes(output.job.input_bytes)} before`,
              });
            }
            if (output.size_bytes) accessories.push({ text: formatBytes(output.size_bytes) });
            return (
              <List.Item
                key={output.path}
                id={output.path}
                icon={fileImage(output.path, imageLike(output.path) ? "image" : undefined)}
                title={fileName(output.path)}
                subtitle={output.job.sources.length === 1 ? `from ${fileName(output.job.sources[0])}` : undefined}
                accessories={accessories}
                quickLook={{ path: output.path, name: fileName(output.path) }}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action title="Show in Finder" icon={Icon.Finder} onAction={() => showInFinder(output.path)} />
                      <Action title="Open" icon={Icon.ArrowNe} onAction={() => open(output.path)} />
                      <Action.ToggleQuickLook shortcut={Keyboard.Shortcut.Common.ToggleQuickLook} />
                      <Action.CopyToClipboard
                        title="Copy File"
                        content={{ file: output.path }}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section>
                      <Action
                        title="Add to Shelf"
                        icon={tinted(Icon.Tray)}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                        onAction={() =>
                          withToast({ working: "Adding to Shelf", done: "Added to Shelf" }, () =>
                            addPathsToDroppy([output.path], "shelf"),
                          )
                        }
                      />
                      {allPaths.length > 1 ? (
                        <Action
                          title="Add All to Shelf"
                          icon={tinted(Icon.Tray)}
                          onAction={() =>
                            withToast(
                              { working: "Adding to Shelf", done: `Added ${plural(allPaths.length, "File")} to Shelf` },
                              () => addPathsToDroppy(allPaths, "shelf"),
                            )
                          }
                        />
                      ) : null}
                      <Action.CopyToClipboard
                        title="Copy Path"
                        content={output.path}
                        shortcut={Keyboard.Shortcut.Common.CopyPath}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      ) : null}
      {failures.length > 0 ? (
        <List.Section title="Failed">
          {failures.map((job) => (
            <List.Item
              key={job.sources.join("|")}
              id={`failed-${job.sources.join("|")}`}
              icon={{ source: Icon.XMarkCircle, tintColor: Color.Red }}
              title={job.sources.map(fileName).join(", ")}
              subtitle={job.error}
              accessories={[{ icon: Icon.Info, tooltip: job.error ?? "" }]}
              actions={
                <ActionPanel>
                  {job.sources[0] ? <Action.ShowInFinder path={job.sources[0]} /> : null}
                  <Action.CopyToClipboard title="Copy Error" content={job.error ?? ""} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}

function imageLike(filePath: string): boolean {
  return /\.(png|jpe?g|gif|webp|bmp)$/i.test(filePath);
}

function compressSummary(result: TransformFilesResult): string | undefined {
  if (result.operation !== "compress" || !result.input_bytes || result.output_bytes === undefined) return undefined;
  return `${formatBytes(result.input_bytes)} to ${formatBytes(result.output_bytes)}`;
}
