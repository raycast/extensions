import { LaunchProps } from "@raycast/api";
import { useState } from "react";
import { readState, resolveLink } from "./linkerbell";
import { NotInstalled } from "./NotInstalled";
import { ProfilePicker } from "./targets";

/** Pick a profile or browser for a link: open, in a new window, or privately. */
export default function Command(props: LaunchProps<{ arguments: Arguments.OpenInProfile }>) {
  const [state] = useState(readState);
  const [link] = useState(() => resolveLink(props.arguments.url));
  if (!state) return <NotInstalled />;
  return <ProfilePicker state={state} link={link} />;
}
