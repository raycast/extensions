import { type LaunchProps, LaunchType, launchCommand, popToRoot } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

const COMMANDS = {
  search_invoices: "Search Invoices",
  create_invoice: "Create Invoice",
  search_clients: "Search Clients",
  create_client: "Create Client",
  search_products: "Search Products",
  create_product: "Create Product",
  search_costs: "Search Costs",
  upload_cost: "Upload Cost",
};

type CommandName = keyof typeof COMMANDS;

/** Opens another command, which fails when the user has disabled it. `context` is passed on to it. */
export async function openCommand(name: CommandName, context?: LaunchProps["launchContext"]) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: `Could not open ${COMMANDS[name]}` });
  }
}

/** Leaves a form after its record was saved. `saved` says so when the list cannot be opened. */
export async function openListAfterSaving(name: CommandName, saved: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    // The form must not stay open, as submitting it again would create a duplicate.
    await popToRoot();
    await showFailureToast(error, { title: `${saved}, but ${COMMANDS[name]} could not be opened` });
  }
}
