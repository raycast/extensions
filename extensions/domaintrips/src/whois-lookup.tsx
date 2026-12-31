import { LaunchProps } from "@raycast/api";
import { useMemo } from "react";
import ToolResult from "./components/ToolResult";
import { hostOf } from "./lib/input";

export default function Command(props: LaunchProps<{ arguments: Arguments.WhoisLookup }>) {
  const domain = hostOf(props.arguments.domain);
  const body = useMemo(() => ({ domain }), [domain]);
  return <ToolResult slug="whois-lookup" title="WHOIS Lookup" target={domain} body={body} />;
}
