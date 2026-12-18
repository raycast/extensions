import { Alert, confirmAlert, showHUD } from "@raycast/api";
import { request } from "./client";
import { restart } from "./network";

export default async function Reboot() {
  try {
    const result = await restart(
      () =>
        confirmAlert({
          title: "Redémarrer la Freebox ?",
          message:
            "Internet, le Wi-Fi, le téléphone, la télévision et les téléchargements risquent d’être interrompus pendant plusieurs minutes pour tous les utilisateurs.",
          dismissAction: { title: "Annuler" },
          primaryAction: { title: "Redémarrer", style: Alert.ActionStyle.Destructive },
        }),
      async () => {
        await request("/system/reboot/", "POST");
        await showHUD("Redémarrage demandé. En attente du retour de la connexion Internet…");
      },
      async () => (await request<{ state: string }>("/connection/")).state,
      () => new Promise((resolve) => setTimeout(resolve, 5000)),
    );
    if (result === "online") await showHUD("Freebox • Connexion Internet rétablie");
    if (result === "unconfirmed") await showHUD("Retour en ligne non confirmé. Consultez « Détails de la connexion ».");
  } catch (error) {
    await showHUD(error instanceof Error ? error.message : "Impossible de confirmer le redémarrage de la Freebox");
  }
}
