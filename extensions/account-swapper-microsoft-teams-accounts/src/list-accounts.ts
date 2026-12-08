import { openAccountSwapper } from "./account-swapper";

export default async function command() {
  await openAccountSwapper("accounts");
}
