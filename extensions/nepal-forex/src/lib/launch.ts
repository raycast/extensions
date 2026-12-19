import { launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { BankId } from "./types";

/** What Convert Currency opens with: the currency to convert from and the bank to use. */
export interface ConverterContext {
  currency?: string;
  /** Bank to show first; the user can still switch from the actions. */
  bank?: BankId;
}

/** Opens Convert Currency, showing why if it can't be launched (for example when the command is disabled). */
export async function openConverter(context?: ConverterContext) {
  try {
    await launchCommand({ name: "convert-currency", type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't open Convert Currency" });
  }
}
