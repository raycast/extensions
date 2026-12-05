import { unmountAllManagedShares } from "./unmount-runner";

export default async function Command() {
  await unmountAllManagedShares();
}
