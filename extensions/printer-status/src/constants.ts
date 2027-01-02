export interface OidConfig {
  totalPagesOid: string;
  blackPagesOid: string;
  colorPagesOid: string;
  supplyDescriptionBaseOid: string;
  supplyMaxCapacityBaseOid: string;
  supplyLevelBaseOid: string;
  modelNameOid: string;
  serialNumberOid: string;
  printerNameOid: string;
  wasteTonerBottleOid: string;
  wasteTonerBottleMaxCapacityOid: string;
  uptimeOid: string;
  printerGeneralStatusOid: string;
  displayMessage1Oid: string;
  displayMessage2Oid: string;
  displayMessage3Oid: string;
  displayMessage4Oid: string;
}

export const DEFAULT_OIDS: OidConfig = {
  // Page Counts
  totalPagesOid: "1.3.6.1.2.1.43.10.2.1.4.1.1",
  blackPagesOid: "1.3.6.1.4.1.253.8.53.13.2.1.6.1.20.34",
  colorPagesOid: "1.3.6.1.4.1.253.8.53.13.2.1.6.1.20.33",

  // Printer-MIB supply table. Xerox C325 exposes toner cartridges here, but
  // indexes can vary, so the code discovers entries by their descriptions.
  supplyDescriptionBaseOid: "1.3.6.1.2.1.43.11.1.1.6",
  supplyMaxCapacityBaseOid: "1.3.6.1.2.1.43.11.1.1.8",
  supplyLevelBaseOid: "1.3.6.1.2.1.43.11.1.1.9",

  // General Info
  modelNameOid: "1.3.6.1.2.1.1.1.0",
  serialNumberOid: "1.3.6.1.2.1.43.5.1.1.17.1",
  printerNameOid: "1.3.6.1.2.1.1.5.0",

  // Status
  wasteTonerBottleOid: "1.3.6.1.2.1.43.11.1.1.9.1.10",
  wasteTonerBottleMaxCapacityOid: "1.3.6.1.2.1.43.11.1.1.8.1.10",
  uptimeOid: "1.3.6.1.2.1.1.3.0",
  printerGeneralStatusOid: "1.3.6.1.2.1.25.3.5.1.1.1",
  displayMessage1Oid: "1.3.6.1.2.1.43.16.5.1.2.1.1",
  displayMessage2Oid: "1.3.6.1.2.1.43.16.5.1.2.1.2",
  displayMessage3Oid: "1.3.6.1.2.1.43.16.5.1.2.1.3",
  displayMessage4Oid: "1.3.6.1.2.1.43.16.5.1.2.1.4",
};

const PRINTER_STATUS_BASE_OID = "1.3.6.1.2.1.25.3.5.1.1";
const DETECTED_ERROR_STATE_BASE_OID = "1.3.6.1.2.1.25.3.5.1.2";

/**
 * Host Resources MIB hrPrinterDetectedErrorState, for the same printer index as the configured hrPrinterStatus OID.
 * A custom status OID outside that table doesn't tell the index, so the default one is used.
 */
export const getDetectedErrorStateOid = (printerGeneralStatusOid: string): string => {
  const statusOid = printerGeneralStatusOid.trim();
  const index = statusOid.startsWith(`${PRINTER_STATUS_BASE_OID}.`)
    ? statusOid.slice(PRINTER_STATUS_BASE_OID.length + 1)
    : "1";
  return `${DETECTED_ERROR_STATE_BASE_OID}.${index}`;
};

export interface RawOidPreferences extends Partial<OidConfig> {
  /** Preference key retained for existing custom display-line-1 OIDs. */
  printerStatusOid?: string;
}

export const getOidConfig = (preferences: RawOidPreferences): OidConfig => ({
  totalPagesOid: preferences.totalPagesOid || DEFAULT_OIDS.totalPagesOid,
  blackPagesOid: preferences.blackPagesOid || DEFAULT_OIDS.blackPagesOid,
  colorPagesOid: preferences.colorPagesOid || DEFAULT_OIDS.colorPagesOid,
  supplyDescriptionBaseOid: preferences.supplyDescriptionBaseOid || DEFAULT_OIDS.supplyDescriptionBaseOid,
  supplyMaxCapacityBaseOid: preferences.supplyMaxCapacityBaseOid || DEFAULT_OIDS.supplyMaxCapacityBaseOid,
  supplyLevelBaseOid: preferences.supplyLevelBaseOid || DEFAULT_OIDS.supplyLevelBaseOid,
  modelNameOid: preferences.modelNameOid || DEFAULT_OIDS.modelNameOid,
  serialNumberOid: preferences.serialNumberOid || DEFAULT_OIDS.serialNumberOid,
  printerNameOid: preferences.printerNameOid || DEFAULT_OIDS.printerNameOid,
  wasteTonerBottleOid: preferences.wasteTonerBottleOid || DEFAULT_OIDS.wasteTonerBottleOid,
  wasteTonerBottleMaxCapacityOid:
    preferences.wasteTonerBottleMaxCapacityOid || DEFAULT_OIDS.wasteTonerBottleMaxCapacityOid,
  uptimeOid: preferences.uptimeOid || DEFAULT_OIDS.uptimeOid,
  printerGeneralStatusOid: preferences.printerGeneralStatusOid || DEFAULT_OIDS.printerGeneralStatusOid,
  displayMessage1Oid: preferences.printerStatusOid || DEFAULT_OIDS.displayMessage1Oid,
  displayMessage2Oid: preferences.displayMessage2Oid || DEFAULT_OIDS.displayMessage2Oid,
  displayMessage3Oid: preferences.displayMessage3Oid || DEFAULT_OIDS.displayMessage3Oid,
  displayMessage4Oid: preferences.displayMessage4Oid || DEFAULT_OIDS.displayMessage4Oid,
});
