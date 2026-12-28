import { Toast, showToast } from "@raycast/api";
import { useVaultContext } from "~/context/vault";
import { SENSITIVE_VALUE_PLACEHOLDER } from "~/constants/general";
import { Item } from "~/types/vault";

/**
 * Returns a function that will get the latest value of a vault item.
 * If the value is already known, it will be returned immediately.
 * Otherwise, it will wait for the value to be retrieved from the vault.
 */
function useGetUpdatedVaultItem() {
  const { itemLoader } = useVaultContext();

  async function getItem<TResult extends string | null | undefined>(
    possiblyCachedItem: Item,
    selector: (item: Item) => TResult,
    loadingMessage?: string
  ): Promise<TResult> {
    const currentValue = selector(possiblyCachedItem);
    if (!itemLoader.isCached(possiblyCachedItem) || currentValue !== SENSITIVE_VALUE_PLACEHOLDER) return currentValue;
    const toast = loadingMessage ? await showToast(Toast.Style.Animated, loadingMessage) : undefined;
    try {
      return selector(await itemLoader.resolve(possiblyCachedItem));
    } finally {
      await toast?.hide();
    }
  }
  return getItem;
}

export default useGetUpdatedVaultItem;
