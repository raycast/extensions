export type MidjourneyLevel = "success" | "info" | "warning" | "error";

/** `status-v2.json`, the file that status.midjourney.com reads. */
export interface MidjourneyStatusResponse {
  overall_status: MidjourneyLevel;
  headlines: Array<{
    label: string;
    /** Marks emphasis with `**`. */
    message: string;
    status: MidjourneyLevel;
  }>;
  fetched: string;
}
