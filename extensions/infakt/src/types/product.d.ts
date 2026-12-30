import { FlatRateTaxSymbol } from "@/types/utils";

export type ProductObject = {
  id: number;
  uuid: string;
  name: string;
  symbol?: string | null;
  pkwiu?: string | null;
  cn?: string | null;
  pkob?: string | null;
  unit?: string | null;
  tax_symbol?: string | null;
  quantity?: number | null;
  unit_net_price?: number | null;
  purchase_unit_net_price?: number | null;
  flat_rate_tax_symbol?: FlatRateTaxSymbol | null;
  discount?: string | null;
  gtu_id?: number | null;
};

export type ProductFormValues = {
  name: string;
  unit: string;
  tax_symbol: string;
  unit_net_price: string;
};

export type ProductPayload = {
  product: Pick<ProductFormValues, "name" | "unit" | "tax_symbol"> & {
    unit_net_price: number;
  };
};
