import { ApiPaths } from "@/api/helpers";
import { useEntities } from "@/hooks/useEntities";
import { VatExemptionObject } from "@/types/vat_exemption";

/** Legal grounds for the "zw" rate: the ones chosen in the account's settings, and all the others. */
export function useVatExemptions({ execute }: { execute: boolean }) {
  const selected = useEntities<VatExemptionObject>(ApiPaths.vat_exemptions_selected, { loadAll: true, execute });
  const all = useEntities<VatExemptionObject>(ApiPaths.vat_exemptions, { loadAll: true, execute });

  return {
    selectedExemptions: selected.data,
    otherExemptions: all.data.filter(({ id }) => !selected.data.some((exemption) => exemption.id === id)),
    vatExemptionsIsLoading: selected.isLoading || all.isLoading,
  };
}
