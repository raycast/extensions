import { LaunchProps } from "@raycast/api";
import { useMemo } from "react";
import InvalidInput from "./components/InvalidInput";
import ToolResult from "./components/ToolResult";
import { checkHost } from "./lib/input";

export default function Command(props: LaunchProps<{ arguments: Arguments.SslCheck }>) {
  const checked = checkHost(props.arguments.host);
  const host = checked.ok ? checked.value.host : "";
  const port = checked.ok ? checked.value.port : undefined;
  const body = useMemo(() => (port ? { host, port } : { host }), [host, port]);
  if (!checked.ok) return <InvalidInput title="SSL Certificate" error={checked.error} />;
  return <ToolResult slug="ssl-checker" title="SSL Certificate" target={port ? `${host}:${port}` : host} body={body} />;
}
