import type { Parcel } from "../api/parcels";

export type PointKind = "branch" | "postomat" | "address";

export function pointKind(parcel: Parcel, warehouseName?: string): PointKind {
  if (/Doors$/.test(parcel.serviceType ?? "")) return "address";
  const isPostomat = parcel.category === "Postomat" || /поштомат/i.test(warehouseName ?? parcel.address ?? "");
  return isPostomat ? "postomat" : "branch";
}
