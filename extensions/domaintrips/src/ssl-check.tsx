import { LaunchProps } from "@raycast/api";
import { useMemo } from "react";
import ToolResult from "./components/ToolResult";
import { hostOf, portOf } from "./lib/input";

export default function Command(props: LaunchProps<{ arguments: Arguments.SslCheck }>) {
  const host = hostOf(props.arguments.host);
  const port = portOf(props.arguments.host);
  const body = useMemo(() => (port ? { host, port } : { host }), [host, port]);
  return <ToolResult slug="ssl-checker" title="SSL Certificate" target={port ? `${host}:${port}` : host} body={body} />;
}
