import { LaunchProps } from "@raycast/api";
import { useMemo } from "react";
import ToolResult from "./components/ToolResult";

export default function Command(props: LaunchProps<{ arguments: Arguments.IpLookup }>) {
  const query = props.arguments.query.trim();
  const body = useMemo(() => ({ query }), [query]);
  return <ToolResult slug="ip-lookup" title="IP Lookup" target={query} body={body} />;
}
