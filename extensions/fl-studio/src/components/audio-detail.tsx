import { List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { formatFromExtension, readAudioMetadata } from "../lib/audio-metadata.js";
import type { AudioFile } from "../lib/audio-scanner.js";
import { displayPath, formatFileSize } from "../utils.js";

function formatDuration(seconds: number): string {
  const wholeSeconds = Math.floor(seconds);
  return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, "0")}`;
}

export function AudioDetail({ file }: { file: AudioFile }) {
  const { data, isLoading } = usePromise(readAudioMetadata, [file.path]);
  const metadata = data?.status === "ok" ? data.metadata : undefined;
  const Label = List.Item.Detail.Metadata.Label;
  const channels = metadata?.channels;
  const fields = [
    ["Format", (metadata?.format ?? formatFromExtension(file.extension))?.toUpperCase()],
    ["Duration", metadata?.durationSeconds !== undefined ? formatDuration(metadata.durationSeconds) : undefined],
    ["Sample Rate", metadata?.sampleRate ? `${metadata.sampleRate / 1000} kHz` : undefined],
    ["Bit Depth", metadata?.bitDepth ? `${metadata.bitDepth}-bit` : undefined],
    ["Channels", channels === 1 ? "Mono" : channels === 2 ? "Stereo" : channels?.toString()],
    ["Bitrate", metadata?.bitrateKbps ? `${metadata.bitrateKbps} kbps` : undefined],
    ["Size", formatFileSize(file.size)],
    ["Project", file.projectName],
    ["Last Modified", new Date(file.modifiedAt).toLocaleString()],
    ["Full Path", displayPath(file.path)],
  ] as const;

  return (
    <List.Item.Detail
      isLoading={isLoading}
      metadata={
        <List.Item.Detail.Metadata>
          {data?.status === "dataless" && <Label title="Audio Metadata" text="Not downloaded" />}
          {data?.status === "unavailable" && <Label title="Audio Metadata" text="Unavailable" />}
          {fields.map(([title, text]) => text && <Label key={title} title={title} text={text} />)}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
