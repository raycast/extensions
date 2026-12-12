import { Action, ActionPanel, Icon, List, useNavigation } from "@raycast/api";
import { fileManager, fileState$ } from "../managers/fileManager";
import { ActionType } from "../type/action";
import { FileType } from "../type/file";
import { loudnessToMarkdown } from "../utils/ffmpeg";
import { NormalizeLoudnessForm, NormalizePeakForm, TrimSilenceForm } from "./audioForms";

type FileContext = { fileType: FileType; hasAudioStream: boolean };

interface Option {
  key: ActionType;
  title: string;
  icon: Icon;
  /** Whether the action makes sense for the selected file */
  available: (file: FileContext) => boolean;
  execute?: () => void;
  /** Opens a form instead of running right away */
  form?: () => Parameters<ReturnType<typeof useNavigation>["push"]>[0];
  pop?: boolean;
  detail: () => List.Item.Props["detail"];
}

const isVideo = (file: FileContext) => file.fileType === FileType.video;
const isAudio = (file: FileContext) => file.fileType === FileType.audio;
const always = () => true;

/** Progress detail for the original video actions. */
function ProcessDetail({ actionType, idle }: { actionType: ActionType; idle: string }) {
  const process = fileState$.process.use();
  const processing = fileState$.processing.use();
  const latestAction = fileState$.latestAction.use();
  let content = idle;
  if (processing && latestAction === actionType) {
    content = `Processing: ${process} %`;
  } else if (process === 100 && latestAction === actionType) {
    content = "Processed";
  }
  return <List.Item.Detail markdown={content} />;
}

function LoudnessDetail() {
  const loudness = fileState$.loudness.use();
  const processing = fileState$.processing.use();
  if (loudness) {
    return <List.Item.Detail markdown={loudnessToMarkdown(loudness)} />;
  }
  return (
    <List.Item.Detail
      markdown={
        processing
          ? "Measuring…"
          : "## Measure Loudness\n\nPress enter to measure integrated loudness, loudness range, true peak and sample peak (EBU R128). The result also shows in the file details."
      }
    />
  );
}

const markdownDetail = (markdown: () => string) => () => <List.Item.Detail markdown={markdown()} />;

const options: { title: string; list: Option[] }[] = [
  {
    title: "Audio",
    list: [
      {
        icon: Icon.Gauge,
        key: ActionType.measureLoudness,
        title: "Measure Loudness",
        available: (file) => file.hasAudioStream,
        execute: fileManager.audio.measureLoudness,
        detail: () => <LoudnessDetail />,
      },
      {
        icon: Icon.SpeakerHigh,
        key: ActionType.normalizeLoudness,
        title: "Normalize to LUFS…",
        available: isAudio,
        form: () => <NormalizeLoudnessForm />,
        detail: markdownDetail(
          () =>
            "## Normalize to LUFS\n\nSet a target in LUFS and a true-peak ceiling. Plain gain is used whenever the peaks allow it; otherwise it stops and tells you, or uses a limiter if you choose that.\n\nWrites a new file next to the original in the same format.",
        ),
      },
      {
        icon: Icon.SpeakerArrowUp,
        key: ActionType.normalizePeak,
        title: "Normalize to dB…",
        available: isAudio,
        form: () => <NormalizePeakForm />,
        detail: markdownDetail(
          () =>
            "## Normalize to dB\n\nPlain gain so the sample peak or true peak lands on your target.\n\nWrites a new file next to the original in the same format.",
        ),
      },
      {
        icon: Icon.MinusCircle,
        key: ActionType.trimSilence,
        title: "Trim Silence…",
        available: isAudio,
        form: () => <TrimSilenceForm />,
        detail: markdownDetail(
          () =>
            "## Trim Silence\n\nRemoves silence at the start and/or end below a threshold you set. Silence in the middle is kept.\n\nWrites a new file next to the original in the same format.",
        ),
      },
    ],
  },
  {
    title: "Video",
    list: [
      {
        icon: Icon.FilmStrip,
        key: ActionType.convertVideoLoop,
        title: "Convert VideoLoop",
        available: isVideo,
        execute: fileManager.convert.videoloopmp4,
        detail: () => (
          <ProcessDetail
            actionType={ActionType.convertVideoLoop}
            idle={`## Convert file to VideoLoop
Press enter to start conversion.

------------------------------

This process will create a .mp4-file without sound and place it in the same folder as the original, with "_videoloop" as a suffix. The file is encoded using x264 at around 4000kbps, scaling the short end to become 1080p. This uses the Very Slow preset in FFMPEG to maximize quality.`}
          />
        ),
      },
      {
        icon: Icon.Circle,
        key: ActionType.rotate180,
        title: "Rotate 180°",
        available: isVideo,
        execute: fileManager.modify.rotate._180,
        detail: () => <ProcessDetail actionType={ActionType.rotate180} idle="Press enter start rotate" />,
      },
      {
        icon: Icon.RotateClockwise,
        key: ActionType.rotate90,
        title: "Rotate Right (90°)",
        available: isVideo,
        execute: fileManager.modify.rotate.right,
        detail: () => <ProcessDetail actionType={ActionType.rotate90} idle="Press enter start rotate" />,
      },
      {
        icon: Icon.RotateAntiClockwise,
        key: ActionType.rotate_90,
        title: "Rotate Left (-90°)",
        available: isVideo,
        execute: fileManager.modify.rotate.left,
        detail: () => <ProcessDetail actionType={ActionType.rotate_90} idle="Press enter start rotate" />,
      },
    ],
  },
  {
    title: "Copy Info",
    list: [
      {
        icon: Icon.Clipboard,
        key: ActionType.copyVideoInfo,
        title: "Copy File Info",
        available: always,
        execute: fileManager.copy.fileInfo,
        pop: true,
        detail: markdownDetail(
          () => `## Copy file info to clipboard.

Example:
\`\`\`
${fileManager.getFileInfoMarkdown()}
\`\`\`
        `,
        ),
      },
      {
        icon: Icon.Clipboard,
        key: ActionType.copyPath,
        title: "Copy File Path",
        available: always,
        execute: fileManager.copy.filePath,
        pop: true,
        detail: markdownDetail(
          () => `## Copy file path to clipboard.

Example:
\`\`\`
${fileState$.selectedFilePath.get()}
\`\`\``,
        ),
      },
    ],
  },
];

export function RunAction() {
  const { pop, push } = useNavigation();
  const fileType = fileState$.fileType.use();
  const hasAudioStream = fileState$.hasAudioStream.use();
  const loudness = fileState$.loudness.use();
  const detailLoading = fileState$.detailLoading.use();
  // Wait for the selected file's info, so actions and copied details always belong to it
  if (detailLoading) {
    return (
      <List navigationTitle="FFmpeg" isLoading={true}>
        <List.EmptyView icon={Icon.Clock} title="Loading File Info…" />
      </List>
    );
  }
  if (fileType === FileType.other) {
    return (
      <List navigationTitle="FFmpeg" isShowingDetail={false}>
        <List.Item title="Current file is not support by FFmpeg" />
      </List>
    );
  }

  const file: FileContext = { fileType, hasAudioStream };

  return (
    <List navigationTitle="FFmpeg" isShowingDetail={true} filtering={true}>
      {options.map((section) => {
        const items = section.list.filter((item) => item.available(file));
        if (items.length === 0) {
          return null;
        }
        return (
          <List.Section title={section.title} key={section.title}>
            {items.map((item) => (
              <List.Item
                icon={item.icon}
                title={item.title}
                id={item.key}
                key={item.key}
                detail={item.detail()}
                actions={
                  <ActionPanel title="FFmpeg Action">
                    <Action
                      title="Run"
                      onAction={() => {
                        if (item.form) {
                          push(item.form());
                          return;
                        }
                        item.execute?.();
                        if (item.pop) {
                          pop();
                        }
                      }}
                    />
                    {item.key === ActionType.measureLoudness && loudness && (
                      <Action.CopyToClipboard title="Copy Loudness" content={loudnessToMarkdown(loudness)} />
                    )}
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        );
      })}
    </List>
  );
}
