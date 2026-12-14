import { logOutOfYc } from "./lib/logout";

export default async function Command() {
  await logOutOfYc();
}
