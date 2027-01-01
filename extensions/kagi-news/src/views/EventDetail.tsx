// Display view for a single historical event or person from Today in History

import { Detail } from "@raycast/api";
import { HistoricalEvent } from "../interfaces";
import { stripHtml } from "../utils";

interface EventDetailProps {
  event: HistoricalEvent;
}

export function EventDetail({ event }: EventDetailProps) {
  return (
    <Detail
      markdown={`# ${event.year}\n\n${stripHtml(event.content)}`}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Year" text={event.year} />
          <Detail.Metadata.Label title="Type" text={event.type === "people" ? "Person" : "Event"} />
        </Detail.Metadata>
      }
    />
  );
}
