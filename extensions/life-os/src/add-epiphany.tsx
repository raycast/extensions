import { LaunchProps } from "@raycast/api";
import { AddAnything, Draft } from "./add-anything";

export default function AddEpiphany(props: LaunchProps<{ draftValues: Draft }>) {
  return <AddAnything start="epiphany" draft={props.draftValues} />;
}
