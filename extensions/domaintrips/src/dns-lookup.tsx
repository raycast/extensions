import { LaunchProps } from "@raycast/api";
import { useMemo } from "react";
import ToolResult from "./components/ToolResult";
import { hostOf } from "./lib/input";

export default function Command(props: LaunchProps<{ arguments: Arguments.DnsLookup }>) {
  const domain = hostOf(props.arguments.domain);
  const body = useMemo(() => ({ domain }), [domain]);
  return <ToolResult slug="dns-lookup" title="DNS Lookup" target={domain} body={body} />;
}
