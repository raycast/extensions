/**
 * Changes made from Raycast. Each call names the permission it needs, so a missing one is
 * reported as "give the private app X" rather than as a broken connection.
 */
import type { Order, Product } from "./api";
import { ikasQuery } from "./ikas";

const FULFILL_ORDER = `
  mutation fulfillOrder($input: PublicFulFillOrderInput!) {
    fulfillOrder(input: $input) { id }
  }
`;

const UPDATE_PACKAGE_STATUS = `
  mutation updateOrderPackageStatus($input: UpdateOrderPackageStatusInput!) {
    updateOrderPackageStatus(input: $input) { id }
  }
`;

const ADD_TIMELINE_ENTRY = `
  mutation addOrderTimelineEntry($input: PublicTimelineInput!) {
    addOrderTimelineEntry(input: $input)
  }
`;

const SAVE_VARIANT_STOCKS = `
  mutation saveVariantStocks($input: SaveVariantStocksInput!) {
    saveVariantStocks(input: $input) { errors { errorCode } }
  }
`;

const UPDATE_VARIANT_PRICES = `
  mutation updateVariantPrices($input: UpdateVariantPricesInput!) {
    updateVariantPrices(input: $input) { errors { errorCode } }
  }
`;

type Package = NonNullable<Order["orderPackages"]>[number];

/** Lines that are not in any package yet. */
function unpackedLines(order: Order) {
  return order.orderLineItems.filter((line) => !line.deleted && line.status === "UNFULFILLED");
}

function livePackages(order: Order, statuses: string[]): Package[] {
  return (order.orderPackages ?? []).filter((pkg) => !pkg.deleted && statuses.includes(pkg.orderPackageFulfillStatus));
}

/** What can still be done with the order's shipment. */
export function shipmentState(order: Order) {
  const open = order.status === "CREATED";
  const lines = unpackedLines(order);
  const waiting = livePackages(order, ["WAITING_FOR_PACKAGING"]);
  const ready = livePackages(order, ["READY_FOR_SHIPMENT"]);
  const shipped = livePackages(order, ["FULFILLED"]);
  return {
    canPrepare: open && (lines.length > 0 || waiting.length > 0),
    canShip: open && (lines.length > 0 || waiting.length > 0 || ready.length > 0),
    canDeliver: open && shipped.length > 0,
  };
}

/** Marks the order Ready for Shipment: packs the remaining lines and moves waiting packages on. */
export async function prepareShipment(order: Order): Promise<void> {
  const lines = unpackedLines(order);
  if (lines.length) {
    await ikasQuery(
      FULFILL_ORDER,
      {
        input: {
          orderId: order.id,
          lines: lines.map((line) => ({ orderLineItemId: line.id, quantity: line.quantity })),
          markAsReadyForShipment: true,
        },
      },
      "write_orders",
    );
  }
  for (const pkg of livePackages(order, ["WAITING_FOR_PACKAGING"])) {
    await setPackageStatus(order.id, pkg.id, "READY_FOR_SHIPMENT");
  }
}

export interface TrackingInput {
  cargoCompany?: { id: string; name: string };
  trackingNumber?: string;
  trackingLink?: string;
  notifyCustomer: boolean;
}

/** Marks the order Shipped with its tracking details: open packages first, then any lines not packed yet. */
export async function shipOrder(order: Order, tracking: TrackingInput): Promise<void> {
  const trackingInfo = {
    cargoCompany: tracking.cargoCompany?.name,
    cargoCompanyId: tracking.cargoCompany?.id,
    trackingNumber: tracking.trackingNumber || undefined,
    trackingLink: tracking.trackingLink || undefined,
    isSendNotification: tracking.notifyCustomer,
  };
  for (const pkg of livePackages(order, ["WAITING_FOR_PACKAGING", "READY_FOR_SHIPMENT"])) {
    await setPackageStatus(order.id, pkg.id, "FULFILLED", trackingInfo);
  }
  const lines = unpackedLines(order);
  if (lines.length) {
    await ikasQuery(
      FULFILL_ORDER,
      {
        input: {
          orderId: order.id,
          lines: lines.map((line) => ({ orderLineItemId: line.id, quantity: line.quantity })),
          markAsReadyForShipment: false,
          sendNotificationToCustomer: tracking.notifyCustomer,
          trackingInfoDetail: trackingInfo,
        },
      },
      "write_orders",
    );
  }
}

export async function markDelivered(order: Order): Promise<void> {
  for (const pkg of livePackages(order, ["FULFILLED"])) {
    await setPackageStatus(order.id, pkg.id, "DELIVERED");
  }
}

async function setPackageStatus(orderId: string, packageId: string, status: string, trackingInfo?: object) {
  await ikasQuery(UPDATE_PACKAGE_STATUS, { input: { orderId, packageId, status, trackingInfo } }, "write_orders");
}

/** Adds a note to the order's timeline in ikas admin. */
export async function addOrderNote(orderId: string, message: string): Promise<void> {
  await ikasQuery(ADD_TIMELINE_ENTRY, { input: { sourceId: orderId, message } }, "write_orders");
}

export async function saveStock(product: Product, variantId: string, stockLocationId: string, stockCount: number) {
  const data = await ikasQuery<{ saveVariantStocks: { errors: { errorCode: string }[] | null } }>(
    SAVE_VARIANT_STOCKS,
    { input: { stockInputs: [{ productId: product.id, variantId, stockLocationId, stockCount }] } },
    "write_products",
  );
  const error = data.saveVariantStocks.errors?.[0];
  if (error) throw new Error(`ikas stoğu kaydetmedi (${error.errorCode}).`);
}

export async function savePrice(product: Product, variantId: string, sellPrice: number, discountPrice: number | null) {
  const data = await ikasQuery<{ updateVariantPrices: { errors: { errorCode: string }[] | null } }>(
    UPDATE_VARIANT_PRICES,
    {
      input: {
        variantPriceInputs: [{ productId: product.id, variantId, price: { sellPrice, discountPrice } }],
      },
    },
    "write_products",
  );
  const error = data.updateVariantPrices.errors?.[0];
  if (error) throw new Error(`ikas fiyatı kaydetmedi (${error.errorCode}).`);
}
