import { Detail, LaunchProps } from "@raycast/api";
import { PageDetail } from "./components/page-detail";

function normalizeUrl(input: string): string | undefined {
  const value = input.trim();
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    return url.hostname.includes(".") ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export default function Command(props: LaunchProps<{ arguments: Arguments.Read }>) {
  const url = normalizeUrl(props.arguments.url);
  if (!url) {
    return <Detail markdown={`## Invalid URL\n\n"${props.arguments.url}" is not a web address.`} />;
  }
  return <PageDetail url={url} />;
}
