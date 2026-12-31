import { Icon, Keyboard, useNavigation } from "@raycast/api";
import ActionWithReprompt from "~/components/actions/ActionWithReprompt";
import EditItemForm from "~/components/searchVault/editItem/EditItemForm";
import { useSelectedVaultItem } from "~/components/searchVault/context/vaultItem";
import BitwardenContext, { useBitwarden } from "~/context/bitwarden";
import { SessionContext, useSession } from "~/context/session";
import { useVaultContext, VaultContext } from "~/context/vault";

/**
 * Action that pushes the edit form for the currently selected vault item.
 *
 * Like {@link ShowItemDetailsAction}, the pushed screen mounts in a fresh React tree,
 * so the ancestor contexts have to be re-provided around {@link EditItemForm}.
 */
function EditItemAction() {
  const { push } = useNavigation();
  const bitwarden = useBitwarden();
  const session = useSession();
  const vault = useVaultContext();
  const selectedItem = useSelectedVaultItem();

  const showEditForm = () => {
    push(
      <BitwardenContext.Provider value={bitwarden}>
        <SessionContext.Provider value={session}>
          <VaultContext.Provider value={vault}>
            <EditItemForm itemId={selectedItem.id} />
          </VaultContext.Provider>
        </SessionContext.Provider>
      </BitwardenContext.Provider>
    );
  };

  return (
    <ActionWithReprompt
      title="Edit Item"
      icon={Icon.Pencil}
      onAction={showEditForm}
      shortcut={Keyboard.Shortcut.Common.Edit}
      repromptDescription={`Editing <${selectedItem.name}>`}
    />
  );
}

export default EditItemAction;
