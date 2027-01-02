import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { useState } from "react";
import { backupRoot } from "../../lib/actions/dev-flows";
import { recordOperation } from "../../lib/actions/flows";
import { formatBytes, runProcessTask } from "../../lib/actions/process-flows";
import { showFailure } from "../../lib/feedback";
import type { CreateResult } from "../../lib/filesystem/create";
import { fingerprint } from "../../lib/filesystem/stat";
import {
  type AudioTags,
  changeFrameRate,
  codecName,
  contactSheet,
  editAudioTags,
  extractFrames,
  imageMetadata,
  imagePalette,
  type MediaContext,
  mediaInfo,
  splitMedia,
  trimMedia,
  VIDEO_PRESETS,
} from "../../lib/media/kit";
import {
  compactDuration,
  estimateBytes,
  evenFrameTimes,
  formatDuration,
  intervalFrameTimes,
  parseRatio,
  parseTime,
  PRESET_BITRATES,
  splitRanges,
} from "../../lib/media/math";
import {
  appliesTo,
  createMediaPresetStore,
  type MediaOpId,
  type MediaParams,
  newPreset,
  runMediaOp,
} from "../../lib/media/presets";
import type { Preferences } from "../../lib/prefs";
import { raycastStorage } from "../../lib/storage/kv";

const name = (p: string) => basename(p);

/** Runs a job over each file, collecting results; one failure doesn't stop the rest. */
export async function runOverFiles(
  title: string,
  paths: string[],
  prefs: Preferences,
  job: (path: string, ctx: MediaContext) => Promise<CreateResult>,
): Promise<string[]> {
  return runProcessTask(title, prefs, async (ctx) => {
    const results: CreateResult[] = [];
    const failures: string[] = [];
    for (const [i, path] of paths.entries()) {
      if (ctx.signal?.aborted) break;
      try {
        results.push(
          await job(path, {
            ...ctx,
            onProgress: (f) => ctx.onProgress?.((i + f) / paths.length),
          }),
        );
      } catch (error) {
        if (paths.length === 1) throw error;
        failures.push(`${name(path)}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (results.length === 0 && failures.length > 0) throw new Error(failures[0]);
    return { results, message: failures.length ? `${failures.length} failed: ${failures[0]}` : undefined };
  });
}

export function runOp(op: MediaOpId, params: MediaParams, paths: string[], prefs: Preferences, title: string) {
  const targets = paths.filter((p) => appliesTo(op, p));
  return runOverFiles(title, targets, prefs, (path, ctx) => runMediaOp(op, params, path, ctx, prefs.quality));
}

function SavePresetForm({ op, params }: { op: MediaOpId; params: MediaParams }) {
  const { pop } = useNavigation();
  async function submit(v: { name: string }) {
    if (!v.name.trim()) return;
    await createMediaPresetStore(raycastStorage).update((list) => [...list, newPreset(v.name, op, params)]);
    await showToast({ style: Toast.Style.Success, title: "Preset saved", message: "It's in Media Toolkit → Presets" });
    pop();
  }
  return (
    <Form
      navigationTitle="Save as Preset"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Preset" icon={Icon.SaveDocument} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Name" placeholder="Instagram square, Web thumbnail…" autoFocus />
    </Form>
  );
}

/** Form actions for an operation that can also be saved as a preset. */
function OpActions({
  title,
  icon,
  toParams,
  op,
  run,
}: {
  title: string;
  icon: Icon;
  op: MediaOpId;
  toParams: (values: never) => MediaParams | undefined;
  run: (params: MediaParams) => Promise<string[]>;
}) {
  const { push, pop } = useNavigation();
  return (
    <ActionPanel>
      <Action.SubmitForm
        title={title}
        icon={icon}
        onSubmit={async (v: never) => {
          const params = toParams(v);
          if (params && (await run(params)).length > 0) pop();
        }}
      />
      <Action.SubmitForm
        title="Save as Preset…"
        icon={Icon.Bookmark}
        shortcut={Keyboard.Shortcut.Common.Save}
        onSubmit={(v: never) => {
          const params = toParams(v);
          if (params) push(<SavePresetForm op={op} params={params} />);
        }}
      />
    </ActionPanel>
  );
}

export interface MediaFormProps {
  paths: string[];
  prefs: Preferences;
}

// MARK: Images

export function RotateFlipForm({ paths, prefs }: MediaFormProps) {
  const toParams = (v: { action: string }): MediaParams =>
    v.action.startsWith("flip") ? { direction: v.action.slice(5) } : { degrees: Number(v.action) };
  return (
    <Form
      navigationTitle="Rotate or Flip"
      actions={
        <ActionPanel>
          <RotateSubmit paths={paths} prefs={prefs} toParams={toParams} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="action" title="Action" defaultValue="90">
        <Form.Dropdown.Item value="90" title="Rotate 90° clockwise" icon={Icon.RotateClockwise} />
        <Form.Dropdown.Item value="270" title="Rotate 90° counterclockwise" icon={Icon.RotateAntiClockwise} />
        <Form.Dropdown.Item value="180" title="Rotate 180°" />
        <Form.Dropdown.Item value="flip-horizontal" title="Flip horizontally" />
        <Form.Dropdown.Item value="flip-vertical" title="Flip vertically" />
      </Form.Dropdown>
      <Form.Description text="Creates new files; the originals stay as they are." />
    </Form>
  );
}

function RotateSubmit({
  paths,
  prefs,
  toParams,
}: MediaFormProps & { toParams: (v: { action: string }) => MediaParams }) {
  const { pop, push } = useNavigation();
  const opFor = (p: MediaParams): MediaOpId => ("direction" in p ? "image-flip" : "image-rotate");
  return (
    <>
      <Action.SubmitForm
        title="Apply"
        icon={Icon.RotateClockwise}
        onSubmit={async (v: { action: string }) => {
          const p = toParams(v);
          if ((await runOp(opFor(p), p, paths, prefs, "Rotate or flip")).length > 0) pop();
        }}
      />
      <Action.SubmitForm
        title="Save as Preset…"
        icon={Icon.Bookmark}
        shortcut={Keyboard.Shortcut.Common.Save}
        onSubmit={(v: { action: string }) => {
          const p = toParams(v);
          push(<SavePresetForm op={opFor(p)} params={p} />);
        }}
      />
    </>
  );
}

export function CropRatioForm({ paths, prefs }: MediaFormProps) {
  const [ratio, setRatio] = useState("1:1");
  const [error, setError] = useState<string>();
  const toParams = (v: { ratio: string; custom: string }) => {
    const r = parseRatio(v.ratio === "custom" ? v.custom : v.ratio);
    if (!r) {
      setError("Use a ratio like 16:9");
      return undefined;
    }
    return { rw: r[0], rh: r[1] };
  };
  return (
    <Form
      navigationTitle="Crop to Ratio"
      actions={
        <OpActions
          title="Crop"
          icon={Icon.Crop}
          op="image-ratio"
          toParams={toParams as (v: never) => MediaParams | undefined}
          run={(p) => runOp("image-ratio", p, paths, prefs, "Crop")}
        />
      }
    >
      <Form.Dropdown id="ratio" title="Ratio" value={ratio} onChange={setRatio}>
        <Form.Dropdown.Item value="1:1" title="Square (1:1)" />
        <Form.Dropdown.Item value="4:5" title="Portrait (4:5)" />
        <Form.Dropdown.Item value="3:2" title="Photo (3:2)" />
        <Form.Dropdown.Item value="4:3" title="Classic (4:3)" />
        <Form.Dropdown.Item value="16:9" title="Widescreen (16:9)" />
        <Form.Dropdown.Item value="9:16" title="Story (9:16)" />
        <Form.Dropdown.Item value="custom" title="Custom…" />
      </Form.Dropdown>
      {ratio === "custom" && (
        <Form.TextField
          id="custom"
          title="Custom"
          placeholder="1.91:1"
          error={error}
          onChange={() => setError(undefined)}
        />
      )}
      <Form.Description text="The largest centered crop with that shape." />
    </Form>
  );
}

export function BorderForm({ paths, prefs }: MediaFormProps) {
  const [error, setError] = useState<string>();
  const toParams = (v: { px: string; color: string }) => {
    const px = Number(v.px);
    if (!Number.isInteger(px) || px < 1 || px > 2000) {
      setError("Enter a width in pixels");
      return undefined;
    }
    return { px, color: v.color };
  };
  return (
    <Form
      navigationTitle="Add Border"
      actions={
        <OpActions
          title="Add Border"
          icon={Icon.Maximize}
          op="image-border"
          toParams={toParams as (v: never) => MediaParams | undefined}
          run={(p) => runOp("image-border", p, paths, prefs, "Add border")}
        />
      }
    >
      <Form.TextField
        placeholder="40"
        id="px"
        title="Width (px)"
        defaultValue="40"
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.Dropdown id="color" title="Color" defaultValue="#FFFFFF">
        <Form.Dropdown.Item value="#FFFFFF" title="White" />
        <Form.Dropdown.Item value="#000000" title="Black" />
        <Form.Dropdown.Item value="#1C1C1E" title="Graphite" />
        <Form.Dropdown.Item value="#F2F2F7" title="Light gray" />
      </Form.Dropdown>
    </Form>
  );
}

export function ThumbnailForm({ paths, prefs }: MediaFormProps) {
  return (
    <Form
      navigationTitle="Create Thumbnails"
      actions={
        <OpActions
          title="Create Thumbnails"
          icon={Icon.Image}
          op="image-thumbnail"
          toParams={
            ((v: { size: string; format: string }) => ({ size: Number(v.size), format: v.format })) as (
              v: never,
            ) => MediaParams
          }
          run={(p) => runOp("image-thumbnail", p, paths, prefs, "Thumbnails")}
        />
      }
    >
      <Form.Dropdown id="size" title="Longest Side" defaultValue="512">
        {[128, 256, 512, 1024, 2048].map((s) => (
          <Form.Dropdown.Item key={s} value={String(s)} title={`${s} px`} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown id="format" title="Format" defaultValue="jpeg">
        <Form.Dropdown.Item value="jpeg" title="JPEG" />
        <Form.Dropdown.Item value="png" title="PNG (keeps transparency)" />
      </Form.Dropdown>
    </Form>
  );
}

export function ImageWatermarkForm({ paths, prefs }: MediaFormProps) {
  const [error, setError] = useState<string>();
  const toParams = (v: { text: string; position: string; opacity: string; size: string; color: string }) => {
    if (!v.text.trim()) {
      setError("Enter the text");
      return undefined;
    }
    return {
      text: v.text.trim(),
      position: v.position,
      opacity: Number(v.opacity),
      size: Number(v.size),
      color: v.color,
    };
  };
  return (
    <Form
      navigationTitle="Add Watermark"
      actions={
        <OpActions
          title="Add Watermark"
          icon={Icon.Highlight}
          op="image-watermark"
          toParams={toParams as (v: never) => MediaParams | undefined}
          run={(p) => runOp("image-watermark", p, paths, prefs, "Watermark")}
        />
      }
    >
      <Form.TextField
        id="text"
        title="Text"
        placeholder="© Your Name"
        error={error}
        onChange={() => setError(undefined)}
        autoFocus
      />
      <Form.Dropdown id="position" title="Position" defaultValue="bottom-right">
        <Form.Dropdown.Item value="bottom-right" title="Bottom right" />
        <Form.Dropdown.Item value="bottom-left" title="Bottom left" />
        <Form.Dropdown.Item value="top-right" title="Top right" />
        <Form.Dropdown.Item value="top-left" title="Top left" />
        <Form.Dropdown.Item value="center" title="Center" />
      </Form.Dropdown>
      <Form.Dropdown id="size" title="Size" defaultValue="0.05">
        <Form.Dropdown.Item value="0.03" title="Small" />
        <Form.Dropdown.Item value="0.05" title="Medium" />
        <Form.Dropdown.Item value="0.09" title="Large" />
      </Form.Dropdown>
      <Form.Dropdown id="opacity" title="Opacity" defaultValue="0.6">
        <Form.Dropdown.Item value="0.3" title="30%" />
        <Form.Dropdown.Item value="0.6" title="60%" />
        <Form.Dropdown.Item value="0.9" title="90%" />
      </Form.Dropdown>
      <Form.Dropdown id="color" title="Color" defaultValue="#FFFFFF">
        <Form.Dropdown.Item value="#FFFFFF" title="White" />
        <Form.Dropdown.Item value="#000000" title="Black" />
      </Form.Dropdown>
    </Form>
  );
}

export function ContactSheetForm({ paths, prefs }: MediaFormProps) {
  const { pop } = useNavigation();
  async function submit(v: { columns: string; cell: string; labels: boolean; background: string }) {
    const done = await runProcessTask("Contact sheet", prefs, (ctx) =>
      contactSheet(paths, ctx, {
        columns: v.columns === "auto" ? undefined : Number(v.columns),
        cell: Number(v.cell),
        labels: v.labels,
        background: v.background,
      }),
    );
    if (done.length > 0) pop();
  }
  return (
    <Form
      navigationTitle="Contact Sheet"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Contact Sheet" icon={Icon.AppWindowGrid3x3} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Images" text={`${paths.length} selected`} />
      <Form.Dropdown id="columns" title="Columns" defaultValue="auto">
        <Form.Dropdown.Item value="auto" title="Automatic" />
        {[2, 3, 4, 5, 6, 8].map((c) => (
          <Form.Dropdown.Item key={c} value={String(c)} title={String(c)} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown id="cell" title="Thumbnail Size" defaultValue="320">
        <Form.Dropdown.Item value="200" title="Small" />
        <Form.Dropdown.Item value="320" title="Medium" />
        <Form.Dropdown.Item value="480" title="Large" />
      </Form.Dropdown>
      <Form.Checkbox id="labels" label="Show file names" defaultValue={true} />
      <Form.Dropdown id="background" title="Background" defaultValue="#FFFFFF">
        <Form.Dropdown.Item value="#FFFFFF" title="White" />
        <Form.Dropdown.Item value="#1C1C1E" title="Graphite" />
      </Form.Dropdown>
    </Form>
  );
}

export function PaletteView({ path }: { path: string }) {
  const { data, isLoading } = usePromise(() => imagePalette(path, 8));
  const css = (data ?? []).map((c, i) => `  --color-${i + 1}: ${c.hex};`).join("\n");
  return (
    <List searchBarPlaceholder="Search colors…" isLoading={isLoading} navigationTitle={`Colors · ${name(path)}`}>
      {(data ?? []).map((c) => (
        <List.Item
          key={c.hex}
          title={c.hex}
          icon={{ source: Icon.CircleFilled, tintColor: c.hex }}
          accessories={[{ text: `${Math.round(c.share * 100)}%` }]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Hex" content={c.hex} />
              <Action.CopyToClipboard title="Copy All as CSS" content={`:root {\n${css}\n}`} />
              <Action.CopyToClipboard
                title="Copy All as JSON"
                content={JSON.stringify(
                  (data ?? []).map((x) => x.hex),
                  null,
                  2,
                )}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export function PhotoInfoView({ path }: { path: string }) {
  const { data, isLoading } = usePromise(() => imageMetadata([path]));
  const m = data?.[0];
  const hasGps = m?.latitude !== undefined && m?.longitude !== undefined;
  const mapUrl = hasGps ? `https://maps.apple.com/?ll=${m?.latitude},${m?.longitude}` : undefined;
  const row = (title: string, value: unknown) =>
    value === undefined || value === "" ? null : (
      <Detail.Metadata.Label key={title} title={title} text={String(value)} />
    );
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={name(path)}
      markdown={`![](${encodeURI(`file://${path}`)}?raycast-height=220)`}
      metadata={
        m && !m.error ? (
          <Detail.Metadata>
            {row("Size", m.width && m.height ? `${m.width} × ${m.height}` : undefined)}
            {row("Camera", [m.make, m.model].filter(Boolean).join(" ") || undefined)}
            {row("Lens", m.lens)}
            {row("Taken", m.taken)}
            {row("Exposure", m.exposure ? `1/${Math.round(1 / m.exposure)} s` : undefined)}
            {row("Aperture", m.fNumber ? `ƒ/${m.fNumber}` : undefined)}
            {row("ISO", m.iso)}
            {row("Focal Length", m.focalLength ? `${m.focalLength} mm` : undefined)}
            {row("Color", [m.colorModel, m.profile].filter(Boolean).join(", ") || undefined)}
            {row("Software", m.software)}
            <Detail.Metadata.Separator />
            {hasGps ? (
              <Detail.Metadata.Link
                title="Location"
                text={`${m.latitude?.toFixed(5)}, ${m.longitude?.toFixed(5)}`}
                target={mapUrl as string}
              />
            ) : (
              <Detail.Metadata.Label title="Location" text="None" />
            )}
            <Detail.Metadata.TagList title="Metadata">
              {(m.groups ?? []).map((g) => (
                <Detail.Metadata.TagList.Item key={g} text={g} color={g === "GPS" ? Color.Orange : undefined} />
              ))}
            </Detail.Metadata.TagList>
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {mapUrl && <Action.OpenInBrowser title="Show Location in Maps" url={mapUrl} />}
          {m && <Action.CopyToClipboard title="Copy as JSON" content={JSON.stringify(m, null, 2)} />}
        </ActionPanel>
      }
    />
  );
}

// MARK: Video and audio

export function MediaInfoView({ path }: { path: string }) {
  const { data, isLoading, error } = usePromise(() => mediaInfo(path), [], { onError: () => undefined });
  const md = error
    ? `## Couldn't read ${name(path)}\n\n${error.message}`
    : data
      ? [
          `## ${name(path)}`,
          `**Duration** ${formatDuration(data.duration)}`,
          "| Track | Codec | Size | Frame rate | Data rate |",
          "| --- | --- | --- | --- | --- |",
          ...data.tracks.map(
            (t) =>
              `| ${t.type} | ${codecName(t.codec)} | ${t.type === "video" ? `${t.width} × ${t.height}` : "—"} | ${t.type === "video" ? `${t.fps} fps` : "—"} | ${t.bitrate ? `${Math.round(t.bitrate / 1000)} kbps` : "—"} |`,
          ),
          Object.keys(data.metadata).length
            ? `\n**Tags**\n\n${Object.entries(data.metadata)
                .map(([k, v]) => `- ${k}: ${v}`)
                .join("\n")}`
            : "",
          data.artwork ? `\nHas cover art (${data.artwork.toUpperCase()}).` : "",
        ].join("\n\n")
      : "";
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="Media Info"
      markdown={md}
      actions={
        data ? (
          <ActionPanel>
            <Action.CopyToClipboard title="Copy as JSON" content={JSON.stringify(data, null, 2)} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

function useDuration(path: string) {
  return usePromise(async () => (await mediaInfo(path)).duration, [], { onError: () => undefined });
}

export function TrimForm({ path, prefs }: { path: string; prefs: Preferences }) {
  const { pop } = useNavigation();
  const duration = useDuration(path);
  const [error, setError] = useState<string>();
  async function submit(v: { start: string; end: string }) {
    const start = v.start.trim() ? parseTime(v.start) : 0;
    const end = v.end.trim() ? parseTime(v.end) : duration.data;
    if (start === undefined || end === undefined) return setError("Use times like 1:30 or 90");
    if (end <= start) return setError("The end must be after the start");
    const done = await runProcessTask("Trim", prefs, (ctx) => trimMedia(path, start, end, ctx));
    if (done.length > 0) pop();
  }
  return (
    <Form
      isLoading={duration.isLoading}
      navigationTitle="Trim"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Trim" icon={Icon.Clock} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="File"
        text={`${name(path)}${duration.data ? ` · ${formatDuration(duration.data)}` : ""}`}
      />
      <Form.TextField id="start" title="Start" placeholder="0:00" error={error} onChange={() => setError(undefined)} />
      <Form.TextField id="end" title="End" placeholder={duration.data ? formatDuration(duration.data) : "the end"} />
      <Form.Description text="Times like 1:30, 90 or 1m30s. Video is cut without re-encoding (at the nearest keyframe); audio is saved as AAC (.m4a)." />
    </Form>
  );
}

export function SplitMediaForm({ path, prefs }: { path: string; prefs: Preferences }) {
  const { pop } = useNavigation();
  const duration = useDuration(path);
  const [mode, setMode] = useState("every");
  const [error, setError] = useState<string>();
  async function submit(v: { value: string }) {
    const total = duration.data;
    if (!total) return setError("Couldn't read the duration");
    let ranges: [number, number][];
    if (mode === "every") {
      const every = parseTime(v.value);
      if (!every || every <= 0) return setError("Enter a length like 5:00");
      ranges = splitRanges(total, { every });
    } else {
      const cuts = v.value.split(",").map((x) => parseTime(x));
      if (cuts.some((c) => c === undefined)) return setError("Use times like 1:30, 4:00");
      ranges = splitRanges(total, { cuts: cuts as number[] });
    }
    if (ranges.length < 2) return setError("That gives only one piece");
    const done = await runProcessTask("Split", prefs, (ctx) => splitMedia(path, ranges, ctx));
    if (done.length > 0) pop();
  }
  return (
    <Form
      isLoading={duration.isLoading}
      navigationTitle="Split"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Split" icon={Icon.AppWindowGrid2x2} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="File"
        text={`${name(path)}${duration.data ? ` · ${formatDuration(duration.data)}` : ""}`}
      />
      <Form.Dropdown id="mode" title="Split" value={mode} onChange={setMode}>
        <Form.Dropdown.Item value="every" title="Into pieces of equal length" />
        <Form.Dropdown.Item value="cuts" title="At these times" />
      </Form.Dropdown>
      <Form.TextField
        id="value"
        title={mode === "every" ? "Length" : "Cut At"}
        placeholder={mode === "every" ? "5:00" : "1:30, 4:00"}
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.Description text="The pieces go into a new folder next to the file." />
    </Form>
  );
}

export function CompressVideoForm({ paths, prefs }: MediaFormProps) {
  const first = paths[0];
  const duration = useDuration(first);
  const [preset, setPreset] = useState(VIDEO_PRESETS[2].id);
  const estimate =
    duration.data && PRESET_BITRATES[preset]
      ? formatBytes(estimateBytes(PRESET_BITRATES[preset], duration.data))
      : undefined;
  return (
    <Form
      navigationTitle="Compress or Resize Video"
      actions={
        <OpActions
          title="Compress"
          icon={Icon.ArrowDown}
          op="video-compress"
          toParams={((v: { preset: string }) => ({ preset: v.preset })) as (v: never) => MediaParams}
          run={(p) => runOp("video-compress", p, paths, prefs, "Compress video")}
        />
      }
    >
      <Form.Dropdown id="preset" title="Quality" value={preset} onChange={setPreset}>
        {VIDEO_PRESETS.map((p) => (
          <Form.Dropdown.Item key={p.id} value={p.id} title={p.label} />
        ))}
      </Form.Dropdown>
      <Form.Description
        title="Estimate"
        text={estimate ? `About ${estimate} for ${name(first)} (${formatDuration(duration.data ?? 0)})` : "—"}
      />
      <Form.Description text="Re-encodes with Apple's encoders; HEVC gives smaller files at the same quality. Videos are never enlarged." />
    </Form>
  );
}

export function FramesForm({ path, prefs }: { path: string; prefs: Preferences }) {
  const { pop } = useNavigation();
  const duration = useDuration(path);
  const [mode, setMode] = useState("count");
  const [error, setError] = useState<string>();
  async function submit(v: { value: string; format: "png" | "jpeg" }) {
    const total = duration.data;
    if (!total) return setError("Couldn't read the duration");
    let times: number[];
    if (mode === "count") {
      const n = Number(v.value);
      if (!Number.isInteger(n) || n < 1 || n > 500) return setError("Enter 1 to 500 frames");
      times = evenFrameTimes(total, n);
    } else if (mode === "interval") {
      const every = parseTime(v.value);
      if (!every) return setError("Enter an interval like 10 or 0:30");
      times = intervalFrameTimes(total, every);
    } else {
      const t = parseTime(v.value);
      if (t === undefined || t > total) return setError(`Enter a time up to ${formatDuration(total)}`);
      times = [t];
    }
    const done = await runProcessTask("Extract frames", prefs, (ctx) =>
      extractFrames(path, times, ctx, { format: v.format, quality: prefs.quality }),
    );
    if (done.length > 0) pop();
  }
  return (
    <Form
      isLoading={duration.isLoading}
      navigationTitle="Extract Frames"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Extract Frames" icon={Icon.Image} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="mode" title="Frames" value={mode} onChange={setMode}>
        <Form.Dropdown.Item value="count" title="A number of evenly spaced frames" />
        <Form.Dropdown.Item value="interval" title="One every…" />
        <Form.Dropdown.Item value="at" title="One frame at a time (thumbnail)" />
      </Form.Dropdown>
      <Form.TextField
        id="value"
        title={mode === "count" ? "How Many" : mode === "interval" ? "Every" : "At"}
        defaultValue={mode === "count" ? "6" : ""}
        placeholder={mode === "count" ? "6" : mode === "interval" ? "10 (seconds)" : "0:05"}
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.Dropdown id="format" title="Format" defaultValue="jpeg">
        <Form.Dropdown.Item value="jpeg" title="JPEG" />
        <Form.Dropdown.Item value="png" title="PNG" />
      </Form.Dropdown>
    </Form>
  );
}

export function BitrateForm({ paths, prefs }: MediaFormProps) {
  return (
    <Form
      navigationTitle="Audio Bit Rate"
      actions={
        <OpActions
          title="Convert"
          icon={Icon.Music}
          op="audio-bitrate"
          toParams={((v: { kbps: string }) => ({ kbps: Number(v.kbps) })) as (v: never) => MediaParams}
          run={(p) => runOp("audio-bitrate", p, paths, prefs, "Audio bit rate")}
        />
      }
    >
      <Form.Dropdown id="kbps" title="Bit Rate" defaultValue="128">
        <Form.Dropdown.Item value="64" title="64 kbps (speech)" />
        <Form.Dropdown.Item value="96" title="96 kbps" />
        <Form.Dropdown.Item value="128" title="128 kbps" />
        <Form.Dropdown.Item value="192" title="192 kbps" />
        <Form.Dropdown.Item value="256" title="256 kbps (music)" />
      </Form.Dropdown>
      <Form.Description text="Saves AAC (.m4a) copies." />
    </Form>
  );
}

export function FrameRateForm({ paths, prefs, ffmpeg }: MediaFormProps & { ffmpeg?: string }) {
  const { pop } = useNavigation();
  async function submit(v: { fps: string }) {
    const done = await runOverFiles("Change frame rate", paths, prefs, (p, ctx) =>
      changeFrameRate(p, Number(v.fps), ffmpeg, ctx),
    );
    if (done.length > 0) pop();
  }
  return (
    <Form
      navigationTitle="Change Frame Rate"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Change Frame Rate" icon={Icon.Gauge} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="fps" title="Frame Rate" defaultValue="30">
        {[15, 24, 25, 30, 60].map((f) => (
          <Form.Dropdown.Item key={f} value={String(f)} title={`${f} fps`} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}

export function TagsForm({ path, prefs, ffmpeg }: { path: string; prefs: Preferences; ffmpeg?: string }) {
  const { pop } = useNavigation();
  const info = usePromise(() => mediaInfo(path), [], { onError: () => undefined });
  const m = info.data?.metadata ?? {};
  async function submit(v: AudioTags & { artwork: string[] }) {
    try {
      const tags: AudioTags = {
        title: v.title,
        artist: v.artist,
        album: v.album,
        genre: v.genre,
        date: v.date,
        track: v.track,
      };
      const { backupPath } = await editAudioTags(path, tags, backupRoot(), ffmpeg, {}, v.artwork[0]);
      const print = await fingerprint(path);
      if (print)
        await recordOperation(prefs, "edit", `Edited tags of ${name(path)}`, [
          { path, fingerprint: print, backupPath },
        ]);
      await showToast({ style: Toast.Style.Success, title: "Tags saved", message: "Undo restores the original" });
      pop();
    } catch (e) {
      await showFailure(e, "Couldn't save the tags");
    }
  }
  if (info.isLoading) return <Form isLoading />;
  return (
    <Form
      navigationTitle="Edit Tags"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Tags" icon={Icon.SaveDocument} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="File" text={name(path)} />
      <Form.TextField placeholder="Song title" id="title" title="Title" defaultValue={m.title ?? ""} />
      <Form.TextField placeholder="Artist" id="artist" title="Artist" defaultValue={m.artist ?? ""} />
      <Form.TextField placeholder="Album" id="album" title="Album" defaultValue={m.albumName ?? ""} />
      <Form.TextField placeholder="Genre" id="genre" title="Genre" defaultValue={m.type ?? ""} />
      <Form.TextField placeholder="2026" id="date" title="Year" defaultValue={m.creationDate?.slice(0, 4) ?? ""} />
      <Form.TextField id="track" title="Track" placeholder="3 or 3/12" />
      <Form.FilePicker
        id="artwork"
        title="Cover Art"
        allowMultipleSelection={false}
        canChooseDirectories={false}
        info="Optional: a JPEG or PNG to replace the artwork"
      />
      <Form.Description text="Changes the file itself without re-encoding (uses ffmpeg). The original is kept so Undo can restore it." />
    </Form>
  );
}

export function durationLabel(seconds: number | undefined) {
  return seconds === undefined ? "" : compactDuration(seconds);
}
