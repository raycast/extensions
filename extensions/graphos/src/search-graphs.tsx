import type { LaunchProps } from "@raycast/api";
import { BrowseSchema } from "./browse-schema";
import { LaunchDetails } from "./launches";
import { ProposalDetails } from "./proposals";
import { parseResult } from "./result-link";
import { CheckDetails } from "./schema-checks";
import { VariantList } from "./variant-list";

export default function SearchGraphs({ launchContext }: LaunchProps) {
  const result = parseResult(launchContext);
  if (!result) return <VariantList />;

  const { graphRef, id, view } = result;
  switch (view) {
    case "check":
      return <CheckDetails graphRef={graphRef} checkId={id} />;
    case "launch":
      return <LaunchDetails graphRef={graphRef} launchId={id} />;
    case "proposal":
      return <ProposalDetails graphRef={graphRef} proposalId={id} />;
    case "schema":
      return <BrowseSchema graphRef={graphRef} coordinate={id} />;
  }
}
