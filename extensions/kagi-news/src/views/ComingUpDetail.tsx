// Display view for a single upcoming event from Coming Up, with the stories covering it

import { Detail } from "@raycast/api";
import { ComingUpEvent } from "../interfaces";
import { API_BASE_URL, formatComingUpDate } from "../utils";

interface ComingUpDetailProps {
  event: ComingUpEvent;
}

export function ComingUpDetail({ event }: ComingUpDetailProps) {
  const stories = event.stories
    .map(
      (story) =>
        `- [${story.title}](${API_BASE_URL}${story.url})${story.category_name ? ` (${story.category_name})` : ""}`,
    )
    .join("\n");

  return (
    <Detail
      markdown={`# ${event.title}\n\n## Stories\n${stories}`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Date" text={formatComingUpDate(event.date)} />
        </Detail.Metadata>
      }
    />
  );
}
