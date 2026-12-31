import { LaunchProps } from "@raycast/api";
import { useMemo } from "react";
import ToolResult from "./components/ToolResult";
import { hostOf } from "./lib/input";

export default function Command(props: LaunchProps<{ arguments: Arguments.SslCheck }>) {
  const host = hostOf(props.arguments.host);
  const body = useMemo(() => ({ host }), [host]);
  return <ToolResult slug="ssl-checker" title="SSL Certificate" target={host} body={body} />;
}
