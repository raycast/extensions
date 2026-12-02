export interface Service {
  id: number;
orderNumber: number | null;
  name: string;
  productSlug: string | null;
  productName: string | null;
  status: "active" | "pending" | "suspended" | "cancelled" | "terminated"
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
