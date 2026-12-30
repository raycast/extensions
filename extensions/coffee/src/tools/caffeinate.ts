import { startCaffeinate, caffeinationReply } from "../utils";

/**
 * Prevents your computer from going to sleep indefinitely until manually disabled
 */
export default async function () {
  const { prevention, batteryRefusal } = await startCaffeinate({ menubar: true, status: true }, undefined, "");
  if (batteryRefusal) return batteryRefusal;

  return caffeinationReply("until you manually disable it", prevention);
}
