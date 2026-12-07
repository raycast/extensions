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
    toast.title = partial ? "Change partly done" : "Change failed";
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
    <ActionPanel.Section title="Order Actions">
      {state.canShip && (
        <Action.Push
          title="Ship Order"
          icon={Icon.Airplane}
          shortcut={{ modifiers: ["cmd", "shift"], key: "g" }}
          target={<ShipForm order={order} onChanged={onChanged} />}
        />
      )}
      {state.canPrepare && (
        <Action
          title="Mark as Ready for Shipment"
          icon={Icon.Box}
          shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
          onAction={async () => {
            const ok = await confirmAlert({
              title: `Mark #${number} as ready for shipment?`,
              message: "All unpacked items go into one package.",
              primaryAction: { title: "Mark" },
            });
            if (ok)
              await run(
                "Preparing shipment…",
                `#${number} is ready for shipment`,
                () => prepareShipment(order),
                onChanged,
              );
          }}
        />
      )}
      {state.canDeliver && (
        <Action
          title="Mark as Delivered"
          icon={Icon.CheckCircle}
          onAction={async () => {
            const ok = await confirmAlert({
              title: `Mark #${number} as delivered?`,
              primaryAction: { title: "Mark" },
            });
            if (ok) await run("Updating…", `#${number} delivered`, () => markDelivered(order), onChanged);
          }}
        />
      )}
      <Action.Push
        title="Add Note"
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
        !value?.trim() || /^https?:\/\/\S+$/.test(value.trim()) ? undefined : "Enter a link that starts with https://",
    },
    async onSubmit(values) {
      const trackingNumber = values.trackingNumber.trim();
      if (!trackingNumber) {
        const ok = await confirmAlert({
          title: "Ship without a tracking number?",
          message: "The customer will not be able to track the package.",
          primaryAction: { title: "Ship Anyway", style: Alert.ActionStyle.Destructive },
        });
        if (!ok) return;
      }
      setLast({ cargoCompanyId: values.cargoCompanyId, notifyCustomer: values.notifyCustomer });
      const company = companies?.find((item) => item.id === values.cargoCompanyId);
      const result = await run(
        "Shipping order…",
        `#${number} shipped`,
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
      navigationTitle={`Ship #${number}`}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Ship Order" icon={Icon.Airplane} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="The order is marked as Shipped and the tracking details are added to the package." />
      <Form.Dropdown title="Carrier" {...itemProps.cargoCompanyId}>
        <Form.Dropdown.Item value="" title="None" />
        {(companies ?? []).map((company) => (
          <Form.Dropdown.Item key={company.id} value={company.id} title={company.name} />
        ))}
      </Form.Dropdown>
      <Form.TextField title="Tracking Number" placeholder="Carrier tracking number" {...itemProps.trackingNumber} />
      <Form.TextField title="Tracking Link" placeholder="Optional, https://…" {...itemProps.trackingLink} />
      <Form.Checkbox label="Notify customer" {...itemProps.notifyCustomer} />
    </Form>
  );
}

function NoteForm({ order, onChanged }: { order: Order; onChanged: () => void }) {
  const { pop } = useNavigation();
  const number = order.orderNumber ?? "-";
  const { handleSubmit, itemProps } = useForm<{ message: string }>({
    async onSubmit(values) {
      const result = await run(
        "Adding note…",
        "Note added",
        () => addOrderNote(order.id, values.message.trim()),
        onChanged,
      );
      if (result === "done") pop();
    },
    validation: { message: (value) => (value?.trim() ? undefined : "The note cannot be empty") },
  });

  return (
    <Form
      navigationTitle={`Add Note to #${number}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Note" icon={Icon.Message} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="The note is added to the order's timeline in the ikas admin. The customer does not see it." />
      <Form.TextArea
        title="Note"
        placeholder="For example: Customer called, address confirmed"
        {...itemProps.message}
      />
    </Form>
  );
}
