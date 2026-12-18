import { Alert, confirmAlert, showHUD } from "@raycast/api";
import { request } from "./client";
import { restart } from "./network";

export default async function Reboot() {
  try {
    const result = await restart(
      () =>
        confirmAlert({
          title: "Restart Freebox Server?",
          message:
            "Internet, Wi-Fi, phone, TV and downloads may stop for several minutes for everyone on this network.",
          primaryAction: { title: "Restart", style: Alert.ActionStyle.Destructive },
        }),
      async () => {
        await request("/system/reboot/", "POST");
        await showHUD("Freebox restart requested. Waiting for Internet…");
      },
      async () => (await request<{ state: string }>("/connection/")).state,
      () => new Promise((resolve) => setTimeout(resolve, 5000)),
    );
    if (result === "online") await showHUD("Freebox • Internet is back online");
    if (result === "unconfirmed") await showHUD("Could not verify recovery. Check Connection Details.");
  } catch (error) {
    await showHUD(error instanceof Error ? error.message : "Could not confirm Freebox restart");
  }
}
