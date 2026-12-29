import { environment } from "@raycast/api";

// Only installed Store commands can start OAuth or access real task data.
// Mocha independently verifies the signed-in account and its task permissions.
export const liveTasksEnabled = environment.isDevelopment === false;
