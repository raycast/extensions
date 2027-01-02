import { LaunchProps } from "@raycast/api";
import { AddAnything, Draft } from "./add-anything";

export default function AddPerson(props: LaunchProps<{ draftValues: Draft }>) {
  return <AddAnything start="person" draft={props.draftValues} />;
}
