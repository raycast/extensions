export type AppleStatusType =
  | "Outage"
  | "Issue"
  | "Performance"
  | "Maintenance";

export interface AppleEvent {
  messageId: string;
  statusType: AppleStatusType;
  /** "ongoing" | "resolved" | "upcoming" | "completed" */
  eventStatus: string;
  message: string;
  usersAffected?: string | null;
  epochStartDate: number;
  epochEndDate?: number | null;
}

export interface AppleService {
  serviceName: string;
  events: AppleEvent[];
}

/** `/support/systemstatus/data/system_status_{locale}.js` */
export interface AppleStatusResponse {
  /** True when Apple replaces the service list with one global message. */
  drpost: boolean;
  drMessage: string | null;
  services: AppleService[];
}
