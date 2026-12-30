export type PlayStationStatusType = "Outage" | "Degraded" | "Maintenance";

export interface PlayStationStatus {
  statusId: string;
  statusType: PlayStationStatusType;
  startDate: string;
  modifiedDate: string;
  /** Locale → text. Only has the locales of the affected country. */
  message?: { messages?: Partial<Record<string, string>> };
}

export interface PlayStationCountry {
  countryCode: string;
  countryName: string;
  /** Country-wide problems, plus a copy of each service problem. */
  status: PlayStationStatus[];
  services: Array<{
    serviceId: string;
    serviceName: string;
    status: PlayStationStatus[];
  }>;
}

/** `/data/statuses/region/{region}.json` */
export interface PlayStationRegionResponse {
  countries: PlayStationCountry[];
}
