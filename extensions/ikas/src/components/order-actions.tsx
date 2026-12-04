import { Action, ActionPanel, Alert, confirmAlert, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useCachedPromise, useCachedState, useForm } from "@raycast/utils";
import { listCargoCompanies, type Order } from "../lib/api";
import {
  addOrderNote,
  markDelivered,
  PartialChangeError,
  prepareShipment,
  shipmentState,
  shipOrder,
} from "../lib/actions";

/**
 * Runs a change and reports it. Returns "done", "partial" when ikas took only some of the
 * requests (the order is reloaded then, and a form showing the old order should close), or
 * "failed" when nothing changed.
 */
async function run(
  title: string,
  done: string,
  task: () => Promise<void>,
  onChanged: () => void,
): Promise<"done" | "partial" | "failed"> {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await task();
    toast.style = Toast.Style.Success;
    toast.title = done;
    onChanged();
    return "done";
  } catch (error) {
    const partial = error instanceof PartialChangeError;
    toast.style = Toast.Style.Failure;
    toast.title = partial ? "İşlem yarım kaldı" : "İşlem yapılamadı";
    toast.message = error instanceof Error ? error.message : String(error);
    if (partial) onChanged();
    return partial ? "partial" : "failed";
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

/** Cargo company and the notify choice carry over to the next shipment. */
const LAST_SHIPMENT_KEY = "ship-form-last";

function ShipForm({ order, onChanged }: { order: Order; onChanged: () => void }) {
  const { pop } = useNavigation();
  const { data: companies, isLoading } = useCachedPromise(listCargoCompanies, [], { onError: () => undefined });
  const [last, setLast] = useCachedState(LAST_SHIPMENT_KEY, { cargoCompanyId: "", notifyCustomer: true });
  const number = order.orderNumber ?? "-";

  const { handleSubmit, itemProps } = useForm<ShipValues>({
    initialValues: { ...last, trackingNumber: "", trackingLink: "" },
    validation: {
      trackingLink: (value) =>
        !value?.trim() || /^https?:\/\/\S+$/.test(value.trim()) ? undefined : "https:// ile başlayan bir link yaz",
    },
    async onSubmit(values) {
      const trackingNumber = values.trackingNumber.trim();
      if (!trackingNumber) {
        const ok = await confirmAlert({
          title: "Takip numarası olmadan kargoya verilsin mi?",
          message: "Müşteri kargosunu takip edemez.",
          primaryAction: { title: "Yine de Kargoya Ver", style: Alert.ActionStyle.Destructive },
        });
        if (!ok) return;
      }
      setLast({ cargoCompanyId: values.cargoCompanyId, notifyCustomer: values.notifyCustomer });
      const company = companies?.find((item) => item.id === values.cargoCompanyId);
      const result = await run(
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
      // After a partial change this form holds the old order; go back to the reloaded one.
      if (result !== "failed") pop();
    },
  });

  return (
    <Form
      navigationTitle={`#${number} Kargoya Ver`}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Kargoya Ver" icon={Icon.Airplane} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Sipariş Gönderildi olarak işaretlenir ve takip bilgisi pakete eklenir." />
      <Form.Dropdown title="Kargo Firması" {...itemProps.cargoCompanyId}>
        <Form.Dropdown.Item value="" title="Seçilmedi" />
        {(companies ?? []).map((company) => (
          <Form.Dropdown.Item key={company.id} value={company.id} title={company.name} />
        ))}
      </Form.Dropdown>
      <Form.TextField title="Takip Numarası" placeholder="Kargo takip numarası" {...itemProps.trackingNumber} />
      <Form.TextField title="Takip Linki" placeholder="İsteğe bağlı, https://…" {...itemProps.trackingLink} />
      <Form.Checkbox label="Müşteriye bildirim gönder" {...itemProps.notifyCustomer} />
    </Form>
  );
}

function NoteForm({ order, onChanged }: { order: Order; onChanged: () => void }) {
  const { pop } = useNavigation();
  const number = order.orderNumber ?? "-";
  const { handleSubmit, itemProps } = useForm<{ message: string }>({
    async onSubmit(values) {
      const result = await run(
        "Not ekleniyor…",
        "Not eklendi",
        () => addOrderNote(order.id, values.message.trim()),
        onChanged,
      );
      if (result === "done") pop();
    },
    validation: { message: (value) => (value?.trim() ? undefined : "Not boş olamaz") },
  });

  return (
    <Form
      navigationTitle={`#${number} Not Ekle`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Notu Kaydet" icon={Icon.Message} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Not, ikas panelinde siparişin zaman akışına eklenir. Müşteri görmez." />
      <Form.TextArea title="Not" placeholder="Örneğin: Müşteri aradı, adres teyit edildi" {...itemProps.message} />
    </Form>
  );
}
