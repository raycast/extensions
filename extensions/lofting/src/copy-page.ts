import { LaunchProps } from "@raycast/api";
import { copyToFigma } from "./lofting";

export default async function Command(props: LaunchProps<{ arguments: Arguments.CopyPage }>) {
  await copyToFigma(props.arguments.url);
}
