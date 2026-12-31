import { LaunchProps } from "@raycast/api";
import { useMemo } from "react";
import ToolResult from "./components/ToolResult";
import { urlOf } from "./lib/input";

export default function Command(props: LaunchProps<{ arguments: Arguments.SecurityHeaders }>) {
  const url = urlOf(props.arguments.url);
  const body = useMemo(() => ({ url }), [url]);
  return <ToolResult slug="security-headers" title="Security Headers" target={url} body={body} />;
}
