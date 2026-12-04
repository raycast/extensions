import { Action, ActionPanel, Alert, confirmAlert, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { listCargoCompanies, type Order } from "../lib/api";
import { addOrderNote, markDelivered, prepareShipment, shipmentState, shipOrder } from "../lib/actions";

async function run(title: string, done: string, task: () => Promise<void>, onChanged: () => void): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await task();
    toast.style = Toast.Style.Success;
    toast.title = done;
    onChanged();
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "İşlem yapılamadı";
    toast.message = error instanceof Error ? error.message : String(error);
    return false;
  }
}

/** Shipping steps and notes, for the order list and the full order view. */
export function OrderWriteActions({ order, onChanged }: { order: Order; onChanged: () => void }) {
  const state = shipmentState(order);
  const number = order.orderNumber ?? "-";

  return (
    <ActionPanel.Section title="Sipariş İşlemleri">
      {state.canShip && (
        <Action.Push
          title="Kargoya Ver"
          icon={Icon.Airplane}
          shortcut={{ modifiers: ["cmd", "shift"], key: "g" }}
          target={<ShipForm order={order} onChanged={onChanged} />}
        />
      )}
      {state.canPrepare && (
        <Action
          title="Kargoya Hazır Olarak İşaretle"
          icon={Icon.Box}
          shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
          onAction={async () => {
            const ok = await confirmAlert({
              title: `#${number} kargoya hazır olarak işaretlensin mi?`,
              message: "Paketlenmemiş tüm ürünler tek pakette toplanır.",
              primaryAction: { title: "İşaretle" },
            });
            if (ok)
              await run("Kargoya hazırlanıyor…", `#${number} kargoya hazır`, () => prepareShipment(order), onChanged);
          }}
        />
      )}
      {state.canDeliver && (
        <Action
          title="Teslim Edildi Olarak İşaretle"
          icon={Icon.CheckCircle}
          onAction={async () => {
            const ok = await confirmAlert({
              title: `#${number} teslim edildi olarak işaretlensin mi?`,
              primaryAction: { title: "İşaretle" },
            });
            if (ok) await run("Güncelleniyor…", `#${number} teslim edildi`, () => markDelivered(order), onChanged);
          }}
        />
      )}
      <Action.Push
        title="Not Ekle"
        icon={Icon.Message}
        shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
        target={<NoteForm order={order} onChanged={onChanged} />}
      />
    </ActionPanel.Section>
  );
}

interface ShipValues {
  cargoCompanyId: string;
  trackingNumber: string;
  trackingLink: string;
  notifyCustomer: boolean;
}

function ShipForm({ order, onChanged }: { order: Order; onChanged: () => void }) {
  const { pop } = useNavigation();
  const { data: companies, isLoading } = useCachedPromise(listCargoCompanies, [], { onError: () => undefined });
  const number = order.orderNumber ?? "-";

  async function submit(values: ShipValues) {
    const trackingNumber = values.trackingNumber.trim();
    if (!trackingNumber) {
      const ok = await confirmAlert({
        title: "Takip numarası olmadan kargoya verilsin mi?",
        message: "Müşteri kargosunu takip edemez.",
        primaryAction: { title: "Yine de Kargoya Ver", style: Alert.ActionStyle.Destructive },
      });
      if (!ok) return;
    }
    const company = companies?.find((item) => item.id === values.cargoCompanyId);
    const ok = await run(
      "Kargoya veriliyor…",
      `#${number} kargoya verildi`,
      () =>
        shipOrder(order, {
          cargoCompany: company,
          trackingNumber,
          trackingLink: values.trackingLink.trim(),
          notifyCustomer: values.notifyCustomer,
        }),
      onChanged,
    );
    if (ok) pop();
  }

  return (
    <Form
      navigationTitle={`#${number} Kargoya Ver`}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Kargoya Ver" icon={Icon.Airplane} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Sipariş Gönderildi olarak işaretlenir ve takip bilgisi pakete eklenir." />
      <Form.Dropdown id="cargoCompanyId" title="Kargo Firması" storeValue>
        <Form.Dropdown.Item value="" title="Seçilmedi" />
        {(companies ?? []).map((company) => (
          <Form.Dropdown.Item key={company.id} value={company.id} title={company.name} />
        ))}
      </Form.Dropdown>
      <Form.TextField id="trackingNumber" title="Takip Numarası" placeholder="Kargo takip numarası" />
      <Form.TextField id="trackingLink" title="Takip Linki" placeholder="İsteğe bağlı, https://…" />
      <Form.Checkbox id="notifyCustomer" label="Müşteriye bildirim gönder" defaultValue storeValue />
    </Form>
  );
}

function NoteForm({ order, onChanged }: { order: Order; onChanged: () => void }) {
  const { pop } = useNavigation();
  const number = order.orderNumber ?? "-";

  return (
    <Form
      navigationTitle={`#${number} Not Ekle`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Notu Kaydet"
            icon={Icon.Message}
            onSubmit={async (values: { message: string }) => {
              const message = values.message.trim();
              if (!message) {
                await showToast({ style: Toast.Style.Failure, title: "Not boş olamaz" });
                return;
              }
              const ok = await run("Not ekleniyor…", "Not eklendi", () => addOrderNote(order.id, message), onChanged);
              if (ok) pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Not, ikas panelinde siparişin zaman akışına eklenir. Müşteri görmez." />
      <Form.TextArea id="message" title="Not" placeholder="Örneğin: Müşteri aradı, adres teyit edildi" />
    </Form>
  );
}
