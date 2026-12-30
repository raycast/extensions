import {
  openExtensionPreferences,
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm, usePromise } from "@raycast/utils";
import QRCode from "qrcode";
import { useState } from "react";
import { request } from "./client";

async function readWifi() {
  const { enabled } = await request<{ enabled: boolean }>("/wifi/config/");
  if (typeof enabled !== "boolean") throw new Error("État du Wi-Fi indisponible");
  return enabled;
}

export default function Wifi() {
  const { data: enabled, error, isLoading, revalidate } = usePromise(readWifi);
  const [changing, setChanging] = useState(false);
  const title = enabled ? "Désactiver le Wi-Fi" : "Activer le Wi-Fi";

  async function toggle() {
    if (changing || isLoading || enabled === undefined) return;
    const confirmed = await confirmAlert({
      title: title + " ?",
      message: enabled
        ? "Tous les appareils connectés en Wi-Fi seront déconnectés. Pour le réactiver, vous devrez peut-être utiliser un câble Ethernet ou les commandes de la Freebox."
        : "Les appareils pourront à nouveau se connecter à la Freebox en Wi-Fi.",
      dismissAction: { title: "Annuler" },
      primaryAction: { title, style: enabled ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default },
    });
    if (!confirmed) return;
    setChanging(true);
    try {
      await request("/wifi/config/", "PUT", { enabled: !enabled });
      await showToast({ style: Toast.Style.Success, title: enabled ? "Wi-Fi désactivé" : "Wi-Fi activé" });
    } catch (e) {
      await showFailureToast(e, { title: "Impossible de confirmer la modification du Wi-Fi" });
    } finally {
      setChanging(false);
      await revalidate();
    }
  }

  return (
    <List isLoading={isLoading || changing} searchBarPlaceholder="Rechercher un réglage Wi-Fi…">
      {!error && enabled !== undefined ? (
        <List.Item
          title="Wi-Fi"
          icon={enabled ? Icon.Wifi : Icon.WifiDisabled}
          accessories={[{ text: enabled ? "Activé" : "Désactivé" }]}
          actions={
            <ActionPanel>
              <Action
                title={title}
                icon={Icon.Wifi}
                onAction={toggle}
                style={enabled ? Action.Style.Destructive : Action.Style.Regular}
              />
              <Action
                title="Actualiser"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
                shortcut={Keyboard.Shortcut.Common.Refresh}
              />
            </ActionPanel>
          }
        />
      ) : error ? (
        <List.Item
          title="Wi-Fi indisponible"
          subtitle={error.message}
          icon={Icon.ExclamationMark}
          actions={
            <ActionPanel>
              <Action title="Ouvrir les préférences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action title="Réessayer" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : null}
      <List.Item
        title="Code QR du Wi-Fi invité"
        icon={Icon.BarCode}
        actions={
          <ActionPanel>
            <Action.Push title="Choisir une clé d’accès invité" icon={Icon.Key} target={<GuestForm />} />
          </ActionPanel>
        }
      />
    </List>
  );
}

type GuestKey = { key: string; comment?: string; ssid?: string };

async function readGuestKeys(): Promise<GuestKey[]> {
  // Some firmware versions lack this endpoint. Manual entry works offline as well.
  try {
    const keys: GuestKey[] = await request<GuestKey[]>("/wifi/custom_key/");
    return keys.filter(
      (item) =>
        typeof item.key === "string" && item.key.length >= 8 && item.key.length <= 63 && !/^\*+$/.test(item.key),
    );
  } catch {
    return [];
  }
}

function escapeWifi(value: string) {
  return value.replace(/[\\;,:"]/g, "\\$&");
}

function GuestForm() {
  const { data: keys = [], isLoading } = usePromise(readGuestKeys);
  const [selected, setSelected] = useState("");
  const { push } = useNavigation();
  const { handleSubmit, itemProps, setValue } = useForm<{ ssid: string; password: string }>({
    validation: {
      ssid: (value) => {
        if (!value) return "Saisissez le nom du réseau invité.";
        if (Buffer.byteLength(value) > 32) return "Le nom du réseau ne doit pas dépasser 32 octets.";
      },
      password: (value) => {
        if (!selected && (!value || value.length < 8 || value.length > 63)) {
          return "Saisissez une clé de 8 à 63 caractères.";
        }
      },
    },
    onSubmit: async ({ ssid, password }) => {
      try {
        const key = selected ? keys[Number(selected)]?.key : password;
        if (!key) throw new Error("Sélectionnez une clé disponible ou saisissez-la manuellement.");
        const code = await QRCode.toDataURL(`WIFI:T:WPA;S:${escapeWifi(ssid)};P:${escapeWifi(key)};;`, {
          width: 640,
        });
        push(
          <Detail navigationTitle="Wi-Fi invité" markdown={`![Code QR du Wi-Fi invité](${code}?raycast-height=350)`} />,
        );
      } catch (error) {
        await showFailureToast(error, { title: "Impossible de générer le code QR" });
      }
    },
  });

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Afficher le code QR" icon={Icon.BarCode} onSubmit={handleSubmit} />
          <Action.OpenInBrowser
            title="Créer une clé d’accès invité avec l’application Free"
            url="https://assistance.free.fr/articles/1923"
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Dans l’application Free, ouvrez Mon Wi-Fi → Wi-Fi invités et créez une clé temporaire limitée à Internet. Le code QR généré sur ce Mac conserve les droits et la durée de validité de la clé." />
      {keys.length > 0 && (
        <Form.Dropdown
          id="guest"
          title="Clé d’accès invité"
          value={selected}
          storeValue={false}
          onChange={(value) => {
            setSelected(value);
            if (value) setValue("ssid", keys[Number(value)]?.ssid ?? "");
          }}
        >
          <Form.Dropdown.Item title="Saisir manuellement" value="" />
          {keys.map((item, index) => (
            <Form.Dropdown.Item
              key={index}
              value={String(index)}
              title={item.comment || `Clé d’accès invité ${index + 1}`}
            />
          ))}
        </Form.Dropdown>
      )}
      <Form.TextField {...itemProps.ssid} title="Nom du réseau" placeholder="Nom du Wi-Fi invité" />
      {!selected && (
        <Form.PasswordField
          {...itemProps.password}
          title="Clé d’accès invité"
          placeholder="Saisissez la clé WPA temporaire"
          storeValue={false}
        />
      )}
    </Form>
  );
}
