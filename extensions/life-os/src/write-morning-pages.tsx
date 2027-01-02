import { LaunchProps } from "@raycast/api";
import { AddAnything, Draft } from "./add-anything";

export default function WriteMorningPages(props: LaunchProps<{ draftValues: Draft }>) {
  return <AddAnything start="morning_page" draft={props.draftValues} />;
}
