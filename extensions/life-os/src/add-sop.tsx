import { LaunchProps } from "@raycast/api";
import { AddAnything, Draft } from "./add-anything";

export default function AddSop(props: LaunchProps<{ draftValues: Draft }>) {
  return <AddAnything start="sop" draft={props.draftValues} />;
}
