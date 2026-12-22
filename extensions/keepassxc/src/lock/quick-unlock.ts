import { authenticate } from "swift:../../swift/KeePassXC";

/**
 * Asks Touch ID to unlock the databases, on macOS only (Windows Hello isn't supported yet)
 *
 * @returns Whether the user authenticated
 */
const quickUnlock =
  process.platform === "darwin" ? () => authenticate("authenticate to access the database(s)") : undefined;

export { quickUnlock };
