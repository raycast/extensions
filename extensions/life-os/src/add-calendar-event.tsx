import { LaunchProps } from "@raycast/api";
import { AddAnything, Draft } from "./add-anything";

export default function AddCalendarEvent(props: LaunchProps<{ draftValues: Draft }>) {
  return <AddAnything start="calendar_event" draft={props.draftValues} />;
}
