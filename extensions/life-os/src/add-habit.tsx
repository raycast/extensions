import { LaunchProps } from "@raycast/api";
import { AddAnything, Draft } from "./add-anything";

export default function AddHabit(props: LaunchProps<{ draftValues: Draft }>) {
  return <AddAnything start="habit" draft={props.draftValues} />;
}
