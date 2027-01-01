export interface Invoice {
  id: number;
  number: string;
  status: "unpaid" | "paid" | "cancelled" | "refunded";
  type: string;
  subtotalCents: number;
  totalCents: number;
  serviceId: number | null;
  dueAt: string;
  paidAt: string | null;
  createdAt: string;
  items: {
    description: string;
    quantity: number;
    unitPriceCents: number;
    totalCents: number;
  }[];
}

export interface Order {
  id: number;
  orderNumber: number;
  productId: number;
  productSlug?: string;
  productName?: string;
  productType?: string;
  projectId?: null | string;
  label?: null | string;
  cycle: string;
  status: string;
  priceCents: number;
  setupFeeCents: number;
  nextDueAt: string;
  provisioningStatus: string;
  provisioningModule?: string;
  rebuildRequired?: boolean;
  vfServerId?: number;
  suspendReason?: null | string;
  suspendedAt?: null | string;
  autoCharge: boolean;
  cancelType?: null | string;
  cancelRequestedAt?: null | string;
  pendingCycle?: null | string;
  pendingCyclePriceCents?: null | number;
  extraIpv4Count: number;
  extraIpv4MonthlyCents: null | number;
  renewalPromotionEligible?: boolean;
  renewalPromotionEndsAt?: string;
  renewalPromotionTotalCents?: number;
  renewalPromotionOriginalCents?: number;
  prepayEnabled?: boolean;
  prepayEligible?: boolean;
  prepayNextDueAt?: string;
  createdAt: string;
}

export interface Service {
  id: number;
  orderNumber: number | null;
  name: string;
  productSlug: string | null;
  productName: string | null;
  status: "active" | "pending" | "suspended" | "cancelled" | "terminated";
  cycle: string;
  priceCents: number;
  nextDueAt: string | null;
  createdAt: string;
  platform: string | null;
  provisioned: boolean;
}

export interface Ticket {
  id: number;
  number: string;
  subject: string;
  status: string;
  priority: string;
  department: string;
  lastActivityAt: string;
  createdAt: string;
  closedAt?: string;
  messageCount?: number;
  relatedOrderId?: number;
  relatedServiceName?: string;
  rating?: number;
  ratedAt?: string;
  mergedIntoTicketId?: number;
}
export interface Pagination {
  total: number;
  totalCount: number;
  openCount: number;
  openLimit: number;
}

export interface ErrorResult {
  code: string;
  message?: string;
}
