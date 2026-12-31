import type { InvoiceServicePayload, Service } from "@/types/invoice";
import type { ProductObject } from "@/types/product";
import { lineTotals, parsePrice, parseQuantity, toPriceInput } from "@/utils/money";

/** One line of the invoice form. `source` is the catalogue product or the existing line it is based on. */
export type InvoiceLine = {
  source: string;
  unitNetPrice: string;
  quantity: string;
};

type Sources = {
  products: ProductObject[];
  /** Lines already on the invoice being edited. */
  services?: Service[];
};

// Fields the form does not show. An update sends them back, so that editing does not clear them, and a
// new line takes them from its product.
const TAX_CODES = ["flat_rate_tax_symbol", "pkwiu", "cn", "pkob", "gtu_id"] as const;

// The form's field ids, which are also the keys of a saved draft.
export const lineFieldIds = (index: number) => ({
  source: `source-${index}`,
  unitNetPrice: `unit-net-price-${index}`,
  quantity: `quantity-${index}`,
});

export const productKey = (product: Pick<ProductObject, "id">) => `product:${product.id}`;

export const serviceKey = (service: Pick<Service, "id">) => `service:${service.id}`;

export const emptyLine = (): InvoiceLine => ({ source: "", unitNetPrice: "", quantity: "" });

export function lineFromProduct(product: ProductObject): InvoiceLine {
  return {
    source: productKey(product),
    unitNetPrice: toPriceInput(product.unit_net_price ?? 0),
    quantity: String(product.quantity ?? 1),
  };
}

export function linesFromServices(services: Service[]): InvoiceLine[] {
  return services.map((service) => ({
    source: serviceKey(service),
    // The discount is sent back separately, so the price has to be the one before it.
    unitNetPrice: toPriceInput(service.unit_net_price_before_discount ?? service.unit_net_price ?? 0),
    quantity: String(service.quantity ?? 1),
  }));
}

export function linesFromDraft(draft?: Record<string, unknown>): InvoiceLine[] {
  const lines: InvoiceLine[] = [];

  for (let index = 0; draft && lineFieldIds(index).source in draft; index++) {
    const ids = lineFieldIds(index);
    lines.push({
      source: String(draft[ids.source] ?? ""),
      unitNetPrice: String(draft[ids.unitNetPrice] ?? ""),
      quantity: String(draft[ids.quantity] ?? ""),
    });
  }

  return lines.length > 0 ? lines : [emptyLine()];
}

function findSource({ source }: InvoiceLine, { products, services = [] }: Sources) {
  const service = services.find((service) => serviceKey(service) === source);
  return { service, item: service ?? products.find((product) => productKey(product) === source) };
}

export function lineErrors(line: InvoiceLine, sources: Sources): Partial<InvoiceLine> {
  if (!findSource(line, sources).item) return { source: "Product is required" };

  return {
    ...(parsePrice(line.unitNetPrice) === null && { unitNetPrice: "Enter an amount, e.g. 99.99" }),
    ...(parseQuantity(line.quantity) === null && { quantity: "Enter a number greater than 0" }),
  };
}

function resolveLine(line: InvoiceLine, sources: Sources) {
  const { item, service } = findSource(line, sources);
  const unitNetPrice = parsePrice(line.unitNetPrice);
  const quantity = parseQuantity(line.quantity);
  if (!item || unitNetPrice === null || quantity === null) return null;

  const totals = lineTotals({ unitNetPrice, quantity, taxSymbol: item.tax_symbol, discount: service?.discount });
  return { item, service, unitNetPrice, quantity, totals };
}

/** The line's net, VAT and gross in grosze, or null while the line is not valid. */
export function previewLine(line: InvoiceLine, sources: Sources) {
  return resolveLine(line, sources)?.totals ?? null;
}

type BuildOptions = Sources & {
  /** inFakt derives the gross price when it creates an invoice, but not when it updates one. */
  withGrossPrice?: boolean;
};

export function buildServices(
  lines: InvoiceLine[],
  { withGrossPrice, ...sources }: BuildOptions,
): InvoiceServicePayload[] {
  return lines.map((line, index) => {
    const resolved = resolveLine(line, sources);
    if (!resolved) throw new Error(`Product ${index + 1} is not valid`);

    const { item, service, unitNetPrice, quantity, totals } = resolved;
    const taxCodes = TAX_CODES.filter((field) => item[field] != null).map((field) => [field, item[field]]);

    return {
      name: item.name,
      unit: item.unit,
      tax_symbol: item.tax_symbol,
      quantity,
      unit_net_price: unitNetPrice,
      ...(withGrossPrice && { gross_price: totals.gross }),
      ...Object.fromEntries(taxCodes),
      ...(service?.discount != null && { discount: service.discount }),
    };
  });
}
