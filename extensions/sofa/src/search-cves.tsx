import { CveList } from "./components/cves";
import { FeedActions, SofaEmptyView } from "./components/shared";
import { useSofa } from "./hooks";

export default function Command() {
  const sofa = useSofa();
  return (
    <CveList
      cves={sofa.dataset?.cves ?? []}
      isLoading={sofa.isLoading}
      showFilter
      emptyView={<SofaEmptyView sofa={sofa} noMatchTitle="No CVE matches" />}
      extraActions={<FeedActions onReload={sofa.reload} />}
    />
  );
}
