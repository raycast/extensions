import {
  openExtensionPreferences,
  Action,
  ActionPanel,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import { useState } from "react";
import { request } from "./client";

interface Download {
  id: number;
  name: string;
  status: string;
  rx_pct?: number;
}

const statusLabels: Record<string, string> = {
  queued: "En attente",
  starting: "Démarrage",
  downloading: "En cours",
  stopping: "Arrêt en cours",
  stopped: "En pause",
  error: "Erreur",
  done: "Terminé",
  seeding: "Partage en cours",
  checking: "Vérification",
  extracting: "Extraction",
  repairing: "Réparation",
  retry: "Nouvelle tentative",
};

function AddDownload({ refresh }: { refresh: () => void }) {
  const { pop } = useNavigation();
  const [pending, setPending] = useState(false);
  const { handleSubmit, itemProps } = useForm<{ url: string }>({
    validation: {
      url: (value) => {
        const url = value?.trim();
        if (!url || !URL.canParse(url) || !["http:", "https:"].includes(new URL(url).protocol)) {
          return "Saisissez une adresse HTTP ou HTTPS.";
        }
      },
    },
    onSubmit: submit,
  });

  async function submit({ url }: { url: string }) {
    if (pending) return;
    setPending(true);
    try {
      const body = new FormData();
      body.set("download_url", url.trim());
      await request("/downloads/add", "POST", body);
      await showToast({ style: Toast.Style.Success, title: "Téléchargement ajouté" });
      refresh();
      pop();
    } catch (error) {
      setPending(false);
      await showFailureToast(error, { title: "Impossible d’ajouter le téléchargement" });
    }
  }

  return (
    <Form
      isLoading={pending}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Ajouter un téléchargement" icon={Icon.Download} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.url} title="URL" placeholder="https://example.com/fichier.zip" />
      <Form.Description text="La Freebox enregistrera le fichier dans son dossier de téléchargement par défaut." />
    </Form>
  );
}

export default function Downloads() {
  const { data, isLoading, error, revalidate } = usePromise(() => request<Download[]>("/downloads/"));
  const [pending, setPending] = useState(false);

  async function changeStatus(id: number, status: "downloading" | "stopped") {
    if (pending) return;
    setPending(true);
    try {
      await request(`/downloads/${id}`, "PUT", { status });
      revalidate();
    } catch (error) {
      await showFailureToast(error, { title: "Impossible de modifier le téléchargement" });
    } finally {
      setPending(false);
    }
  }

  function actions(item?: Download) {
    return (
      <ActionPanel>
        {item?.status === "stopped" && (
          <Action
            title="Reprendre le téléchargement"
            icon={Icon.Play}
            onAction={() => changeStatus(item.id, "downloading")}
          />
        )}
        {item && ["downloading", "queued", "seeding"].includes(item.status) && (
          <Action
            title="Mettre le téléchargement en pause"
            icon={Icon.Pause}
            onAction={() => changeStatus(item.id, "stopped")}
          />
        )}
        {error && <Action title="Ouvrir les préférences" icon={Icon.Gear} onAction={openExtensionPreferences} />}
        <Action.Push
          title="Ajouter un téléchargement"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          target={<AddDownload refresh={revalidate} />}
        />
        <Action
          title="Actualiser"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
      </ActionPanel>
    );
  }

  return (
    <List isLoading={isLoading || pending} searchBarPlaceholder="Rechercher un téléchargement…">
      {(error || !data?.length) && !isLoading && (
        <List.EmptyView
          icon={Icon.Download}
          title={error ? "Téléchargements indisponibles" : "Aucun téléchargement"}
          description={error?.message ?? "Ajoutez un téléchargement à partir d’une URL."}
          actions={actions()}
        />
      )}
      {!error &&
        data?.map((item) => (
          <List.Item
            key={item.id}
            icon={item.status === "stopped" ? Icon.Pause : Icon.Download}
            title={item.name || `Téléchargement n°\u202f${item.id}`}
            accessories={[
              { text: item.rx_pct === undefined ? undefined : `${Math.floor(item.rx_pct / 100)}\u202f%` },
              { tag: statusLabels[item.status] ?? "État inconnu" },
            ]}
            actions={actions(item)}
          />
        ))}
    </List>
  );
}
