import { LaunchProps } from "@raycast/api";
import { AddAnything, Draft } from "./add-anything";

export default function AddBigRock(props: LaunchProps<{ draftValues: Draft }>) {
  return <AddAnything start="big_rock" draft={props.draftValues} />;
}
