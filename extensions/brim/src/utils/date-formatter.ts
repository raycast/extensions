import { format } from "date-fns";

export const getCurrentLocalDate = (): string => format(new Date(), "yyyy-MM-dd");

export const getCurrentLocalMonth = (): string => format(new Date(), "yyyy-MM");

// Weekly rows are keyed by the ISO-week Monday in `YYYY-MM-DD`.
