import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { MEDIA_TOOL_ICONS, toolIcon } from "../tool-icons";

/** Image tools that are also commands keep the command's icon. */
const MEDIA_COMMAND_ICONS: Record<string, { source: string }> = {
  resize: { source: "resize-images.png" },
  optimize: { source: "optimize-images.png" },
  strip: { source: "remove-image-metadata.png" },
};
import { basename } from "node:path";
import type { ReactNode } from "react";
import { capabilities, runImageTool } from "../../lib/actions/convert-flows";
import { Resize } from "../../resize-images";
import { runProcessTask } from "../../lib/actions/process-flows";
import { showFailure } from "../../lib/feedback";
import { extensionOf } from "../../lib/filesystem/names";
import {
  extractArtwork,
  isAnyAudio,
  isAnyVideo,
  isAudio,
  TAGGABLE_AUDIO,
  isEditableImage,
  isVideo,
  mergeMedia,
  normalizeAudio,
  removeAudioTrack,
  waveform,
} from "../../lib/media/kit";
import { appliesTo, createMediaPresetStore, describePreset, type MediaPreset } from "../../lib/media/presets";
import type { Preferences } from "../../lib/prefs";
import { raycastStorage } from "../../lib/storage/kv";
import {
  BitrateForm,
  BorderForm,
  CompressVideoForm,
  ContactSheetForm,
  CropRatioForm,
  FrameRateForm,
  FramesForm,
  ImageWatermarkForm,
  MediaInfoView,
  PaletteView,
  PhotoInfoView,
  RotateFlipForm,
  runOp,
  runOverFiles,
  SplitMediaForm,
  TagsForm,
  ThumbnailForm,
  TrimForm,
} from "./MediaForms";

interface Item {
  id: string;
  title: string;
  subtitle: string;
  icon: Icon;
  section: "Images" | "Video" | "Audio" | "With ffmpeg";
  view?: () => ReactNode;
  run?: () => Promise<unknown>;
  /** Shown but not runnable: says what's missing. */
  needs?: string;
}

const store = () => createMediaPresetStore(raycastStorage);

/** Image, video and audio editing for the Finder selection, plus saved presets. */
export function MediaToolkit({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const images = paths.filter(isEditableImage);
  const videos = paths.filter(isVideo);
  const audio = paths.filter(isAudio);
  const caps = usePromise(() => capabilities(prefs), [], { onError: () => undefined });
  const presets = usePromise(() => store().read());
  const ffmpeg = caps.data?.tools.ffmpeg;
  const one = (list: string[]) => list.length === 1;
  const items: Item[] = [];

  if (images.length > 0) {
    const p = { paths: images, prefs };
    items.push(
      {
        id: "resize",
        title: "Resize",
        subtitle: "Longest side in pixels",
        icon: Icon.Maximize,
        section: "Images",
        view: () => <Resize paths={images} prefs={prefs} />,
      },
      {
        id: "optimize",
        title: "Optimize",
        subtitle: "Smaller files, same look",
        icon: Icon.Gauge,
        section: "Images",
        run: () => runImageTool(images, prefs, "image:optimize"),
      },
      {
        id: "strip",
        title: "Remove All Metadata",
        subtitle: "Camera, location, dates",
        icon: Icon.EyeDisabled,
        section: "Images",
        run: () => runImageTool(images, prefs, "image:strip-metadata"),
      },
      {
        id: "rotate",
        title: "Rotate or Flip",
        subtitle: "90°, 180°, mirror",
        icon: Icon.RotateClockwise,
        section: "Images",
        view: () => <RotateFlipForm {...p} />,
      },
      {
        id: "crop",
        title: "Crop to Ratio",
        subtitle: "Square, 4:5, 16:9, story…",
        icon: Icon.Crop,
        section: "Images",
        view: () => <CropRatioForm {...p} />,
      },
      {
        id: "border",
        title: "Add Border",
        subtitle: "Padding in a color",
        icon: Icon.Maximize,
        section: "Images",
        view: () => <BorderForm {...p} />,
      },
      {
        id: "thumbs",
        title: "Create Thumbnails",
        subtitle: "Small copies for the web",
        icon: Icon.Image,
        section: "Images",
        view: () => <ThumbnailForm {...p} />,
      },
      {
        id: "watermark",
        title: "Add Watermark",
        subtitle: "Text in a corner",
        icon: Icon.Highlight,
        section: "Images",
        view: () => <ImageWatermarkForm {...p} />,
      },
      {
        id: "no-gps",
        title: "Remove Location",
        subtitle: "Strip GPS only; keep camera details",
        icon: Icon.Pin,
        section: "Images",
        run: () => runOp("image-no-location", {}, images, prefs, "Remove location"),
      },
    );
    if (images.length > 1) {
      items.push({
        id: "sheet",
        title: "Contact Sheet",
        subtitle: `${images.length} images in one grid`,
        icon: Icon.AppWindowGrid3x3,
        section: "Images",
        view: () => <ContactSheetForm {...p} />,
      });
    }
    if (one(images)) {
      items.push(
        {
          id: "info",
          title: "Photo Info",
          subtitle: "Camera, exposure, location",
          icon: Icon.Info,
          section: "Images",
          view: () => <PhotoInfoView path={images[0]} />,
        },
        {
          id: "palette",
          title: "Color Palette",
          subtitle: "Dominant colors as hex, CSS or JSON",
          icon: Icon.Swatch,
          section: "Images",
          view: () => <PaletteView path={images[0]} />,
        },
      );
    }
  }

  if (videos.length > 0) {
    items.push(
      {
        id: "compress",
        title: "Compress or Resize",
        subtitle: "480p to 4K, H.264 or HEVC",
        icon: Icon.ArrowDown,
        section: "Video",
        view: () => <CompressVideoForm paths={videos} prefs={prefs} />,
      },
      {
        id: "no-audio",
        title: "Remove Audio Track",
        subtitle: "Silent copy, no re-encoding",
        icon: Icon.SpeakerOff,
        section: "Video",
        run: () => runOverFiles("Remove audio", videos, prefs, (v, ctx) => removeAudioTrack(v, ctx)),
      },
    );
    if (one(videos)) {
      const v = videos[0];
      items.push(
        {
          id: "trim-v",
          title: "Trim",
          subtitle: "Keep a part, no re-encoding",
          icon: Icon.Clock,
          section: "Video",
          view: () => <TrimForm path={v} prefs={prefs} />,
        },
        {
          id: "split-v",
          title: "Split",
          subtitle: "Equal pieces or at times",
          icon: Icon.AppWindowGrid2x2,
          section: "Video",
          view: () => <SplitMediaForm path={v} prefs={prefs} />,
        },
        {
          id: "frames",
          title: "Extract Frames",
          subtitle: "Stills or a thumbnail",
          icon: Icon.Image,
          section: "Video",
          view: () => <FramesForm path={v} prefs={prefs} />,
        },
        {
          id: "info-v",
          title: "Media Info",
          subtitle: "Codecs, size, frame rate, data rate",
          icon: Icon.Info,
          section: "Video",
          view: () => <MediaInfoView path={v} />,
        },
      );
    }
  }

  if (audio.length > 0) {
    items.push({
      id: "bitrate",
      title: "Change Bit Rate",
      subtitle: "AAC copies, 64–256 kbps",
      icon: Icon.Music,
      section: "Audio",
      view: () => <BitrateForm paths={audio} prefs={prefs} />,
    });
    if (one(audio)) {
      const a = audio[0];
      items.push(
        {
          id: "trim-a",
          title: "Trim",
          subtitle: "Keep a part",
          icon: Icon.Clock,
          section: "Audio",
          view: () => <TrimForm path={a} prefs={prefs} />,
        },
        {
          id: "split-a",
          title: "Split",
          subtitle: "Equal pieces or at times",
          icon: Icon.AppWindowGrid2x2,
          section: "Audio",
          view: () => <SplitMediaForm path={a} prefs={prefs} />,
        },
        {
          id: "info-a",
          title: "Media Info",
          subtitle: "Codec, data rate, tags, artwork",
          icon: Icon.Info,
          section: "Audio",
          view: () => <MediaInfoView path={a} />,
        },
        {
          id: "artwork",
          title: "Extract Artwork",
          subtitle: "Save the cover image",
          icon: Icon.Image,
          section: "Audio",
          run: () => runProcessTask("Extract artwork", prefs, (ctx) => extractArtwork(a, ctx)),
        },
      );
    }
  }

  // With ffmpeg, its tools also take formats macOS can't open (MKV, WebM, OGG…).
  const ffVideos = ffmpeg ? paths.filter(isAnyVideo) : videos;
  const ffAudio = ffmpeg ? paths.filter(isAnyAudio) : audio;
  const tagAudio = ffAudio.filter((p) => TAGGABLE_AUDIO.has(extensionOf(basename(p))));
  const av = [...ffVideos, ...ffAudio];
  if (av.length > 0) {
    const needs = ffmpeg ? undefined : "Needs ffmpeg";
    if (ffAudio.length > 0) {
      items.push(
        {
          id: "normalize",
          title: "Normalize Volume",
          subtitle: "Even loudness (−16 LUFS)",
          icon: Icon.SpeakerHigh,
          section: "With ffmpeg",
          needs,
          run: () => runOverFiles("Normalize", ffAudio, prefs, (p, ctx) => normalizeAudio(p, ffmpeg, ctx)),
        },
        {
          id: "waveform",
          title: "Waveform Image",
          subtitle: "A PNG of the sound",
          icon: Icon.LineChart,
          section: "With ffmpeg",
          needs,
          run: () => runOverFiles("Waveform", ffAudio, prefs, (p, ctx) => waveform(p, ffmpeg, ctx)),
        },
      );
      if (one(ffAudio) && tagAudio.length === 1) {
        items.push({
          id: "tags",
          title: "Edit Tags and Artwork",
          subtitle: "Title, artist, album, cover",
          icon: Icon.Tag,
          section: "With ffmpeg",
          needs,
          view: () => <TagsForm path={tagAudio[0]} prefs={prefs} ffmpeg={ffmpeg} />,
        });
      }
    }
    if (ffVideos.length > 0) {
      items.push({
        id: "fps",
        title: "Change Frame Rate",
        subtitle: "15–60 fps",
        icon: Icon.Gauge,
        section: "With ffmpeg",
        needs,
        view: () => <FrameRateForm paths={ffVideos} prefs={prefs} ffmpeg={ffmpeg} />,
      });
    }
    const mergeable =
      ffVideos.length >= 2 && ffAudio.length === 0
        ? ffVideos
        : ffAudio.length >= 2 && ffVideos.length === 0
          ? ffAudio
          : [];
    if (mergeable.length >= 2) {
      items.push({
        id: "merge",
        title: ffVideos.length ? "Merge Clips" : "Merge Audio",
        subtitle: `${mergeable.length} files, in selection order`,
        icon: Icon.Layers,
        section: "With ffmpeg",
        needs,
        run: () => runProcessTask("Merge", prefs, (ctx) => mergeMedia(mergeable, ffmpeg, ctx)),
      });
    }
  }

  const usable = (presets.data ?? []).filter((pr) => paths.some((p) => appliesTo(pr.op, p)));

  async function removePreset(pr: MediaPreset) {
    if (
      await confirmAlert({
        title: `Delete “${pr.name}”?`,
        primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
      })
    ) {
      await presets.mutate(store().update((list) => list.filter((x) => x.id !== pr.id)));
    }
  }

  const summary = [
    images.length && `${images.length} ${images.length === 1 ? "image" : "images"}`,
    videos.length && `${videos.length} ${videos.length === 1 ? "video" : "videos"}`,
    audio.length && `${audio.length} audio`,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <List
      isLoading={caps.isLoading || presets.isLoading}
      navigationTitle="Media Toolkit"
      searchBarPlaceholder={`Media Toolkit · ${summary || "nothing to edit"}`}
    >
      <List.EmptyView
        icon={{ source: "media-toolkit.png" }}
        title="Select images, videos or audio in Finder"
        description="Media Toolkit works on PNG, JPEG, HEIC, TIFF, GIF; MOV, MP4, M4V; M4A, MP3, WAV, AIFF, CAF, FLAC. With ffmpeg also MKV, WebM, AVI, OGG, Opus and more."
      />
      {usable.length > 0 && (
        <List.Section title="Presets">
          {usable.map((pr) => (
            <List.Item
              key={pr.id}
              title={pr.name}
              subtitle={describePreset(pr)}
              icon={toolIcon("media-preset")}
              actions={
                <ActionPanel>
                  <Action
                    title={`Run ${pr.name}`}
                    icon={Icon.Play}
                    onAction={() => void runOp(pr.op, pr.params, paths, prefs, pr.name).catch(showFailure)}
                  />
                  <Action
                    title="Delete Preset"
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["ctrl"], key: "x" }}
                    onAction={() => void removePreset(pr)}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      {(["Images", "Video", "Audio", "With ffmpeg"] as const).map((section) => (
        <List.Section
          key={section}
          title={section}
          subtitle={section === "With ffmpeg" && !ffmpeg ? "brew install ffmpeg" : undefined}
        >
          {items
            .filter((i) => i.section === section)
            .map((i) => (
              <List.Item
                key={i.id}
                title={i.title}
                subtitle={i.subtitle}
                icon={MEDIA_COMMAND_ICONS[i.id] ?? (MEDIA_TOOL_ICONS[i.id] ? toolIcon(MEDIA_TOOL_ICONS[i.id]) : i.icon)}
                accessories={i.needs ? [{ tag: { value: i.needs, color: Color.SecondaryText } }] : []}
                actions={
                  i.needs ? (
                    <ActionPanel>
                      <Action.CopyToClipboard title="Copy Install Command" content="brew install ffmpeg" />
                    </ActionPanel>
                  ) : (
                    <ActionPanel>
                      {i.view ? (
                        <Action.Push title={i.title} icon={i.icon} target={i.view()} />
                      ) : (
                        <Action title={i.title} icon={i.icon} onAction={() => void i.run?.().catch(showFailure)} />
                      )}
                      <Action.ShowInFinder path={paths[0]} title={`Show ${basename(paths[0])} in Finder`} />
                    </ActionPanel>
                  )
                }
              />
            ))}
        </List.Section>
      ))}
    </List>
  );
}
