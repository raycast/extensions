import type { MeetingListItem, MeetingSummary, MeetingTranscript } from "./types";

export function formatSummaryMarkdown(
  meeting: Pick<MeetingListItem, "title" | "summary"> & { fullSummary?: MeetingSummary | null },
): string {
  const summary: Partial<MeetingSummary> | null | undefined = meeting.fullSummary ?? meeting.summary;
  const sections: string[] = [`# ${meeting.title || "Untitled Meeting"}`];

  const overview = summary?.overview || summary?.short_overview || summary?.short_summary || summary?.gist;
  if (overview) {
    sections.push(`## Overview\n\n${overview.trim()}`);
  }

  if (summary?.action_items?.trim()) {
    sections.push(`## Action Items\n\n${summary.action_items.trim()}`);
  }

  if (summary?.shorthand_bullet?.trim()) {
    sections.push(`## Key Notes\n\n${summary.shorthand_bullet.trim()}`);
  }

  if (summary?.keywords && summary.keywords.length > 0) {
    sections.push(`## Keywords\n\n${summary.keywords.map((kw) => `\`${kw}\``).join(" · ")}`);
  }

  if (sections.length === 1) {
    sections.push("_No summary available for this meeting yet._");
  }

  return sections.join("\n\n");
}

export function formatActionItemsText(summary?: Pick<MeetingSummary, "action_items"> | null): string {
  return summary?.action_items?.trim() ?? "";
}

export function formatTranscriptText(transcript: MeetingTranscript): string {
  const sentences = transcript.sentences ?? [];
  if (sentences.length === 0) {
    return "";
  }

  return sentences
    .map((sentence) => {
      const speaker = sentence.speaker_name?.trim() || "Speaker";
      const timestamp = formatSeconds(sentence.start_time);
      return timestamp ? `[${timestamp}] ${speaker}: ${sentence.text}` : `${speaker}: ${sentence.text}`;
    })
    .join("\n");
}

function formatSeconds(seconds?: number | null): string {
  if (seconds === undefined || seconds === null || Number.isNaN(seconds) || seconds < 0) {
    return "";
  }
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}
