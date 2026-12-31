import { getUserInfo } from "../lib/api";

/**
 * Read the connected ChatAcademia account: id, name, email and whether the email is verified. Free. Use it to confirm which account is signed in.
 */
export default async function tool() {
  return getUserInfo();
}
