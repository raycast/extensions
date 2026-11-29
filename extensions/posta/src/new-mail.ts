import { LaunchProps } from "@raycast/api";
import { composeMail } from "./lib/posta";

export default async function Command(props: LaunchProps<{ arguments: Arguments.NewMail }>) {
  const { to, subject } = props.arguments;
  await composeMail({ to, subject });
}
