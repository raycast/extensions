import { open } from "@raycast/api";
import { DASHBOARD_URL } from "./dashboard-url";

export default async function OpenDashboardCommand() {
  await open(DASHBOARD_URL);
}
