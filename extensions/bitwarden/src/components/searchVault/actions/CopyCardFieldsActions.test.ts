import { Clipboard, environment, getPreferenceValues } from "@raycast/api";
import type { ReactElement } from "react";
import type { ActionWithRepromptProps } from "~/components/actions/ActionWithReprompt";
import CopyCardFieldsActions from "./CopyCardFieldsActions";
import CopyObjectStringFieldsActions from "./shared/CopyObjectFieldsActions";

jest.unmock("react");
jest.mock("~/components/searchVault/context/vaultItem", () => ({
  useSelectedVaultItem: () => ({ card: { cardholderName: "Sam", number: "4111111111111111", code: "123" } }),
}));
jest.mock("~/context/vault", () => ({ useVaultContext: () => ({ itemLoader: { isCached: () => false } }) }));
jest.mock("~/utils/hooks/useReprompt", () => jest.fn());

it.each([
  { preference: "passwords", sensitive: true, ordinary: false },
  { preference: "always", sensitive: true, ordinary: true },
  { preference: "never", sensitive: false, ordinary: false },
])("copies Card Fields using the $preference preference", async ({ preference, sensitive, ordinary }) => {
  jest.clearAllMocks();
  jest.replaceProperty(environment, "entryPointName", "search");
  jest.mocked(getPreferenceValues).mockReturnValue({ transientCopySearch: preference });

  const fields = CopyObjectStringFieldsActions(CopyCardFieldsActions().props);
  const actions: ReactElement<ActionWithRepromptProps>[] = fields?.props.children;
  for (const action of actions) await action.props.onAction();

  expect(Clipboard.copy).toHaveBeenCalledWith("123", { concealed: sensitive });
  expect(Clipboard.copy).toHaveBeenCalledWith("4111111111111111", { concealed: sensitive });
  expect(Clipboard.copy).toHaveBeenCalledWith("Sam", { concealed: ordinary });
});
