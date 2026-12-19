import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Icon,
  LocalStorage,
  openExtensionPreferences,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { hostname } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { useRef, useState } from "react";
import { configuredOrigin, pair } from "./client";
import { launch } from "./status";

type Pairing = Awaited<ReturnType<typeof pair>>;

function PairingStatus({ pairing }: { pairing: Pairing }) {
  const abortable = useRef<AbortController | null>(null);
  const { isLoading, error, data } = usePromise(
    async () => {
      const signal = abortable.current?.signal;
      const deadline = Date.now() + 120000;
      while (Date.now() < deadline) {
        await delay(2000, undefined, { signal });
        const result = await pairing.status();
        signal?.throwIfAborted();
        if (result.status === "granted") {
          await LocalStorage.setItem(pairing.storageKey, pairing.app_token);
          return true;
        }
        if (result.status === "denied") throw new Error("La demande d’association a été refusée.");
        if (result.status === "timeout") throw new Error("La demande d’association a expiré.");
        if (result.status !== "pending") throw new Error("La demande d’association n’est plus valide.");
      }
      throw new Error("La demande d’association a expiré.");
    },
    [],
    { abortable, onError: () => undefined },
  );

  if (error)
    return (
      <Detail
        markdown={
          "# Échec de l’association\n\n" + error.message + "\n\nAppuyez sur Échap pour revenir en arrière et réessayer."
        }
      />
    );
  return (
    <Detail
      isLoading={isLoading}
      markdown={
        data
          ? "# Freebox associée\n\nPour gérer le Wi-Fi et les téléchargements ou redémarrer la Freebox, accordez les autorisations nécessaires à l’application dans Freebox OS."
          : "# Confirmez sur votre Freebox Server\n\nAutorisez Raycast Freebox sur l’écran du serveur dans les deux minutes. Gardez cette fenêtre ouverte."
      }
      actions={
        data ? (
          <ActionPanel>
            <Action title="Détails de la connexion" icon={Icon.Globe} onAction={() => launch("connection-details")} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

export default function Authorize() {
  const { push } = useNavigation();
  const [pending, setPending] = useState(false);
  let origin: string;
  try {
    origin = configuredOrigin();
  } catch (error) {
    return (
      <Detail
        markdown={error instanceof Error ? error.message : "Vérifiez l’adresse de votre Freebox."}
        actions={
          <ActionPanel>
            <Action title="Ouvrir les préférences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    );
  }
  async function start() {
    if (pending) return;
    setPending(true);
    try {
      const pairing = await pair(hostname());
      push(<PairingStatus pairing={pairing} />);
    } catch (error) {
      await showFailureToast(error, { title: "Échec de l’association" });
    } finally {
      setPending(false);
    }
  }
  return (
    <Form
      isLoading={pending}
      actions={
        <ActionPanel>
          <Action.SubmitForm icon={Icon.Key} title="Associer la Freebox" onSubmit={start} />
          <Action title="Ouvrir les préférences de l’extension" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Form.Description title="Serveur" text={origin} />
      <Form.Description text="Connectez votre Mac au réseau de la Freebox. Appuyez sur Entrée, puis autorisez l’accès sur l’écran du serveur." />
      {origin.startsWith("http:") && (
        <Form.Description
          title="HTTP local"
          text="Les jetons d’association et de session circulent en clair. Utilisez uniquement un réseau de confiance ou indiquez une adresse HTTPS de confiance dans les préférences."
        />
      )}
    </Form>
  );
}
