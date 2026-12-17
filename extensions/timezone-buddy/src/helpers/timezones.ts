export const LOCAL_TIMEZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

// `Intl.supportedValuesOf` leaves out "UTC", and the machine's own zone may be an alias
// (e.g. "Asia/Calcutta") that isn't in the canonical list, so add both.
export const ALL_TIMEZONES = Array.from(new Set([...Intl.supportedValuesOf("timeZone"), "UTC", LOCAL_TIMEZONE])).sort();
