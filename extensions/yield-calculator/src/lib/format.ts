import { getPreferenceValues } from "@raycast/api";

const { currency } = getPreferenceValues<Preferences>();

const money = new Intl.NumberFormat("en-US", { style: "currency", currency });
const compactMoney = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency,
  notation: "compact",
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 2 });

export const formatMoney = (value: number) => money.format(value);
export const formatCompactMoney = (value: number) => compactMoney.format(value);
export const formatPercent = (value: number) => percent.format(value);

export const formatYears = (years: number) => `${Number(years.toFixed(2))} ${years === 1 ? "year" : "years"}`;
