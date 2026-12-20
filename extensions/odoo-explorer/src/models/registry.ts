import { ModelConfig } from "../lib/types";
import { CONTACT_CONFIG } from "./contact";
import { CRM_LEAD_CONFIG } from "./crm-lead";
import { HELPDESK_TICKET_CONFIG } from "./helpdesk-ticket";
import { INVOICE_CONFIG } from "./invoice";
import { PRODUCT_CONFIG } from "./product";
import { PROJECT_TASK_CONFIG } from "./project-task";
import { PURCHASE_ORDER_CONFIG } from "./purchase-order";
import { SALE_ORDER_CONFIG } from "./sale-order";

/**
 * Registry order defines the default priority order. The first five models are
 * enabled by default in Model Settings.
 */
export const ALL_MODEL_CONFIGS: ModelConfig[] = [
  SALE_ORDER_CONFIG,
  INVOICE_CONFIG,
  CONTACT_CONFIG,
  PRODUCT_CONFIG,
  PURCHASE_ORDER_CONFIG,
  CRM_LEAD_CONFIG,
  PROJECT_TASK_CONFIG,
  HELPDESK_TICKET_CONFIG,
];

export function getModelConfig(model: string): ModelConfig | undefined {
  return ALL_MODEL_CONFIGS.find((config) => config.model === model);
}
