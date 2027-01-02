import { LaunchProps, showToast, Toast } from "@raycast/api";
import { copyToFigma } from "./lofting";

export default async function Command(props: LaunchProps<{ arguments: Arguments.CopySite }>) {
  const pages = props.arguments.pages?.trim() || "10";
  if (!/^\d+$/.test(pages) || +pages < 1) {
    await showToast({ style: Toast.Style.Failure, title: "Pages takes a whole number", message: `Not "${pages}".` });
    return;
  }
  await copyToFigma(props.arguments.url, { pages: +pages });
}
