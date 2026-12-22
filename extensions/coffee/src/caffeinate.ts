import { startCaffeinate, deviceName } from "./utils";

export default async () => {
  await startCaffeinate(
    { menubar: true, status: true },
    `Your ${deviceName()} is now caffeinated`,
    undefined,
    undefined,
    { pauseRunningSchedule: true },
  );
};
