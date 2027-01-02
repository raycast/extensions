import { LaunchProps } from "@raycast/api";
import { useMemo } from "react";
import InvalidInput from "./components/InvalidInput";
import ToolResult from "./components/ToolResult";
import { checkUrl } from "./lib/input";

export default function Command(props: LaunchProps<{ arguments: Arguments.SecurityHeaders }>) {
  const checked = checkUrl(props.arguments.url);
  const url = checked.ok ? checked.value : "";
  const body = useMemo(() => ({ url }), [url]);
  if (!checked.ok) return <InvalidInput title="Security Headers" error={checked.error} />;
  return <ToolResult slug="security-headers" title="Security Headers" target={url} body={body} />;
}
