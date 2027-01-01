import { filterVariables, OPEN_REQUESTS, WAITING_FOR_SHIPMENT, type OrderFilters } from "./filters";
import { ikasQuery } from "./ikas";

export interface Merchant {
  id: string;
  storeName: string | null;
}

export interface OrderAddress {
  firstName: string;
  lastName: string;
  addressLine1: string;
  addressLine2: string | null;
  postalCode: string | null;
  phone: string | null;
  city: { name: string } | null;
  district: { name: string } | null;
  country: { name: string } | null;
}

export interface Order {
  id: string;
  orderNumber: string | null;
  orderedAt: number | null;
  status: string;
  customerId: string | null;
  orderPackageStatus: string | null;
  orderPaymentStatus: string | null;
  totalFinalPrice: number;
  currencyCode: string;
  itemCount: number | null;
  note: string | null;
  customer: { fullName: string | null; email: string | null; phone: string | null } | null;
  shippingAddress: OrderAddress | null;
  salesChannel: { name: string | null } | null;
  orderPackages:
    | {
        id: string;
        orderPackageNumber: string;
        orderPackageFulfillStatus: string;
        orderLineItemIds: string[];
        deleted: boolean;
        trackingInfo: {
          cargoCompany: string | null;
          trackingNumber: string | null;
          trackingLink: string | null;
        } | null;
      }[]
    | null;
  orderLineItems: {
    id: string;
    quantity: number;
    status: string;
    finalPrice: number | null;
    deleted: boolean;
    variant: {
      name: string;
      sku: string | null;
      mainImageId: string | null;
      variantValues: { variantValueName: string | null }[] | null;
    };
  }[];
}

export interface Variant {
  id: string;
  sku: string | null;
  isActive: boolean;
  deleted: boolean;
  barcodeList: string[] | null;
  prices: {
    sellPrice: number;
    discountPrice: number | null;
    currencyCode: string | null;
    priceListId: string | null;
  }[];
  stocks: { stockCount: number; stockLocationId: string; deleted: boolean }[] | null;
  variantValues: { variantTypeName: string | null; variantValueName: string | null }[] | null;
  images: { imageId: string | null; isMain: boolean; order: number }[] | null;
}

export interface Product {
  id: string;
  name: string;
  totalStock: number | null;
  brand: { name: string } | null;
  metaData: { slug: string } | null;
  variants: Variant[];
}

export interface StockLocation {
  id: string;
  name: string;
}

const ORDER_FIELDS = `
  id orderNumber orderedAt status customerId orderPackageStatus orderPaymentStatus
  totalFinalPrice currencyCode itemCount note
  customer { fullName email phone }
  shippingAddress {
    firstName lastName addressLine1 addressLine2 postalCode phone
    city { name } district { name } country { name }
  }
  salesChannel { name }
  orderPackages {
    id orderPackageNumber orderPackageFulfillStatus orderLineItemIds deleted
    trackingInfo { cargoCompany trackingNumber trackingLink }
  }
  orderLineItems {
    id quantity status finalPrice deleted
    variant { name sku mainImageId variantValues { variantValueName } }
  }
`;

const LIST_ORDERS = `
  query listOrders(
    $search: String
    $pagination: PaginationInput
    $orderPackageStatus: OrderPackageStatusEnumInputFilter
    $orderPaymentStatus: OrderPaymentStatusEnumInputFilter
    $status: OrderStatusEnumInputFilter
    $orderedAt: DateFilterInput
    $orderTagIds: StringFilterInput
    $salesChannelId: StringFilterInput
    $customerId: StringFilterInput
  ) {
    listOrder(
      search: $search
      pagination: $pagination
      orderPackageStatus: $orderPackageStatus
      orderPaymentStatus: $orderPaymentStatus
      status: $status
      orderedAt: $orderedAt
      orderTagIds: $orderTagIds
      salesChannelId: $salesChannelId
      customerId: $customerId
      sort: "-orderedAt"
    ) {
      count
      hasNext
      data { ${ORDER_FIELDS} }
    }
  }
`;

const LIST_ORDER_TAGS = `query { listOrderTag { id name deleted } }`;
const LIST_SALES_CHANNELS = `query { listSalesChannel { id name deleted } }`;

/** Orders that never became a sale. Left out of revenue and counts. */
const NOT_SALES = ["CANCELLED", "DRAFT", "REFUNDED", "WAITING_UPSELL_ACTION"];

const ORDERS_BETWEEN = `
  query ordersBetween($orderedAt: DateFilterInput, $status: OrderStatusEnumInputFilter, $pagination: PaginationInput) {
    listOrder(orderedAt: $orderedAt, status: $status, pagination: $pagination, sort: "-orderedAt") {
      hasNext
      data { ${ORDER_FIELDS} }
    }
  }
`;

const OPEN_REQUEST_IDS = `
  query openRequests($status: OrderStatusEnumInputFilter, $orderPackageStatus: OrderPackageStatusEnumInputFilter) {
    listOrder(
      status: $status
      orderPackageStatus: $orderPackageStatus
      pagination: { page: 1, limit: 50 }
      sort: "-updatedAt"
    ) {
      count
      data { id orderNumber orderPackageStatus customer { fullName } shippingAddress { firstName lastName } }
    }
  }
`;

const WAITING_SHIPMENT_COUNT = `
  query waitingShipment($status: OrderStatusEnumInputFilter, $orderPackageStatus: OrderPackageStatusEnumInputFilter) {
    listOrder(status: $status, orderPackageStatus: $orderPackageStatus, pagination: { page: 1, limit: 1 }) {
      count
    }
  }
`;

const LIST_PRODUCTS = `
  query listProducts($search: String, $pagination: PaginationInput, $sort: String, $totalStock: NumberFilterInput) {
    listProduct(search: $search, pagination: $pagination, sort: $sort, totalStock: $totalStock) {
      data {
        id name totalStock
        metaData { slug }
        brand { name }
        variants {
          id sku isActive deleted barcodeList
          prices { sellPrice discountPrice currencyCode priceListId }
          stocks { stockCount stockLocationId deleted }
          variantValues { variantTypeName variantValueName }
          images { imageId isMain order }
        }
      }
    }
  }
`;

const LIST_STOCK_LOCATIONS = `query { listStockLocation { id name deleted } }`;
const LIST_STOREFRONTS = `
  query {
    listStorefront {
      deleted
      domains { name isDefault deleted }
    }
  }
`;
const GET_MERCHANT = `query { getMerchant { id storeName } }`;

const PAGE_LIMIT = 200;
/** Safety cap for the menu bar: 5 x 200 orders a day is plenty, and keeps us far below the rate limit. */
const MAX_TODAY_PAGES = 5;

export async function getMerchant(): Promise<Merchant> {
  const data = await ikasQuery<{ getMerchant: Merchant }>(GET_MERCHANT);
  return data.getMerchant;
}

export const ORDERS_PAGE_SIZE = 30;

export interface OrderPage {
  orders: Order[];
  count: number;
  hasNext: boolean;
}

/** page starts at 1. */
export async function searchOrders(search: string, filters: OrderFilters, page = 1): Promise<OrderPage> {
  const text = search.trim();
  const data = await ikasQuery<{ listOrder: { count: number; hasNext: boolean; data: Order[] } }>(LIST_ORDERS, {
    ...filterVariables(filters),
    search: text || undefined,
    pagination: { page, limit: ORDERS_PAGE_SIZE },
  });
  return { orders: data.listOrder.data, count: data.listOrder.count, hasNext: data.listOrder.hasNext };
}

export interface NamedItem {
  id: string;
  name: string;
}

export async function listOrderTags(): Promise<NamedItem[]> {
  const data = await ikasQuery<{ listOrderTag: (NamedItem & { deleted: boolean })[] }>(LIST_ORDER_TAGS);
  return data.listOrderTag.filter((tag) => !tag.deleted).sort((a, b) => a.name.localeCompare(b.name));
}

export async function listSalesChannels(): Promise<NamedItem[]> {
  const data = await ikasQuery<{ listSalesChannel: (NamedItem & { deleted: boolean })[] }>(LIST_SALES_CHANNELS);
  return data.listSalesChannel.filter((channel) => !channel.deleted);
}

/** all, out of stock, or low: in stock but at most the given number of units. */
export type StockFilter = { kind: "all" } | { kind: "out" } | { kind: "low"; max: number };

export async function searchProducts(search: string, stock: StockFilter = { kind: "all" }): Promise<Product[]> {
  const text = search.trim();
  const totalStock = stock.kind === "out" ? { lte: 0 } : stock.kind === "low" ? { gt: 0, lte: stock.max } : undefined;
  const data = await ikasQuery<{ listProduct: { data: Product[] } }>(LIST_PRODUCTS, {
    search: text || undefined,
    pagination: { page: 1, limit: 30 },
    sort: text ? undefined : totalStock ? "totalStock" : "-updatedAt",
    totalStock,
  });
  return data.listProduct.data;
}

interface StorefrontDomain {
  name: string;
  isDefault: boolean | null;
  deleted: boolean;
}

/**
 * Base address of the online store, such as https://www.mystore.com.
 * Uses the default custom domain when there is one, otherwise the store's myikas.com address.
 */
export async function getStorefrontUrl(storeName: string | null | undefined): Promise<string | null> {
  const fallback = storeName ? `https://${storeName}.myikas.com` : null;
  try {
    const data = await ikasQuery<{ listStorefront: { deleted: boolean; domains: StorefrontDomain[] | null }[] }>(
      LIST_STOREFRONTS,
    );
    const domains = data.listStorefront
      .filter((storefront) => !storefront.deleted)
      .flatMap((storefront) => storefront.domains ?? [])
      .filter((domain) => !domain.deleted);
    const domain = domains.find((item) => item.isDefault) ?? domains[0];
    return domain ? `https://${domain.name}` : fallback;
  } catch {
    // The private app may not be allowed to read storefronts; the myikas.com address still works.
    return fallback;
  }
}

export async function listStockLocations(): Promise<StockLocation[]> {
  const data = await ikasQuery<{ listStockLocation: (StockLocation & { deleted: boolean })[] }>(LIST_STOCK_LOCATIONS);
  return data.listStockLocation.filter((location) => !location.deleted);
}

/** Orders placed in [from, to) that count as sales, newest first, read in pages up to a cap. */
export async function getOrdersBetween(
  from: number,
  to: number,
  maxPages: number,
): Promise<{ orders: Order[]; truncated: boolean }> {
  const orders: Order[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const data = await ikasQuery<{ listOrder: { hasNext: boolean; data: Order[] } }>(ORDERS_BETWEEN, {
      orderedAt: { gte: from, lt: to },
      status: { nin: NOT_SALES },
      pagination: { page, limit: PAGE_LIMIT },
    });
    orders.push(...data.listOrder.data);
    if (!data.listOrder.hasNext) return { orders, truncated: false };
  }
  return { orders, truncated: true };
}

export function sumRevenue(orders: Order[]): Record<string, number> {
  const revenue: Record<string, number> = {};
  for (const order of orders) {
    revenue[order.currencyCode] = (revenue[order.currencyCode] ?? 0) + order.totalFinalPrice;
  }
  return revenue;
}

export interface OpenRequest {
  id: string;
  orderNumber: string | null;
  orderPackageStatus: string | null;
  customer: { fullName: string | null } | null;
  shippingAddress: { firstName: string; lastName: string } | null;
}

export interface TodaySummary {
  orders: Order[];
  /** Revenue per currency, since a store can sell in more than one. */
  revenue: Record<string, number>;
  waitingShipment: number;
  /** Open cancel and return requests, newest first (at most 50). */
  requests: OpenRequest[];
  requestCount: number;
  /** True when there were more orders than the safety cap allowed us to read. */
  truncated: boolean;
}

export async function getTodaySummary(now = new Date()): Promise<TodaySummary> {
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const { orders, truncated } = await getOrdersBetween(startOfDay, startOfDay + 24 * 60 * 60 * 1000, MAX_TODAY_PAGES);
  const status = { nin: NOT_SALES };

  const waiting = await ikasQuery<{ listOrder: { count: number } }>(WAITING_SHIPMENT_COUNT, {
    status,
    orderPackageStatus: { in: WAITING_FOR_SHIPMENT },
  });
  const requests = await ikasQuery<{ listOrder: { count: number; data: OpenRequest[] } }>(OPEN_REQUEST_IDS, {
    status: { nin: ["DRAFT"] },
    orderPackageStatus: { in: OPEN_REQUESTS },
  });

  return {
    orders,
    revenue: sumRevenue(orders),
    waitingShipment: waiting.listOrder.count,
    requests: requests.listOrder.data,
    requestCount: requests.listOrder.count,
    truncated,
  };
}

const LIST_CARGO_COMPANIES = `query { listCargoCompany { id name } }`;

export async function listCargoCompanies(): Promise<NamedItem[]> {
  const data = await ikasQuery<{ listCargoCompany: NamedItem[] }>(LIST_CARGO_COMPANIES);
  return [...data.listCargoCompany].sort((a, b) => a.name.localeCompare(b.name, "tr"));
}

export interface Customer {
  id: string;
  fullName: string | null;
  firstName: string;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  note: string | null;
  orderCount: number | null;
  totalOrderPrice: number | null;
  firstOrderDate: number | null;
  lastOrderDate: number | null;
  createdAt: number | null;
  tags: { name: string }[] | null;
  addresses:
    | {
        isDefault: boolean | null;
        deleted: boolean;
        city: { name: string } | null;
        district: { name: string } | null;
      }[]
    | null;
}

const LIST_CUSTOMERS = `
  query listCustomers($search: String, $pagination: PaginationInput, $sort: String) {
    listCustomer(search: $search, pagination: $pagination, sort: $sort) {
      data {
        id fullName firstName lastName email phone note
        orderCount totalOrderPrice firstOrderDate lastOrderDate createdAt
        tags { name }
        addresses { isDefault deleted city { name } district { name } }
      }
    }
  }
`;

export async function searchCustomers(search: string): Promise<Customer[]> {
  const text = search.trim();
  const data = await ikasQuery<{ listCustomer: { data: Customer[] } }>(
    LIST_CUSTOMERS,
    { search: text || undefined, pagination: { page: 1, limit: 30 }, sort: text ? undefined : "-updatedAt" },
    "read_customers",
  );
  return data.listCustomer.data;
}
