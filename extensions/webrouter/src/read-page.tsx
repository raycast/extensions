import { Detail, LaunchProps } from "@raycast/api";
import { PageDetail } from "./page-detail";
import { normalizeUrl } from "./webrouter";

export default function Command(props: LaunchProps<{ arguments: Arguments.ReadPage }>) {
  const url = normalizeUrl(props.arguments.url);
  if (!url) {
    return <Detail markdown={`# Not a web address\n\n\`${props.arguments.url}\` is not an http or https URL.`} />;
  }
  return <PageDetail url={url} />;
}
