import { LaunchProps, open } from "@raycast/api";
import { searchLink, withTrawler } from "./trawler";

export default async function Command(props: LaunchProps<{ arguments: Arguments.SearchWithTrawler }>) {
  const query = props.arguments.query.trim();
  await withTrawler((trawler) => (query ? open(searchLink(query), trawler) : open(trawler.path)));
}
