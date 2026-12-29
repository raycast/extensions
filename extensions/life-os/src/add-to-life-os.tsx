import { LaunchProps } from "@raycast/api";
import { AddAnything, Draft } from "./add-anything";

export default function AddToLifeOs(props: LaunchProps<{ draftValues: Draft }>) {
  return <AddAnything start="big_rock" draft={props.draftValues} />;
}
