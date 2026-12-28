export interface YieldInput {
  principal: number;
  /** Annual rate as a fraction, e.g. `0.05` for 5%. */
  rate: number;
  /** `0` means simple interest. An APY is a rate compounded once per year. */
  compoundsPerYear: number;
  years: number;
  /** Amount added at the end of each month. */
  monthlyContribution: number;
}

export interface Snapshot {
  years: number;
  deposited: number;
  interest: number;
  balance: number;
}

/** What 1 unit of currency is worth after the given number of years. */
function growthFactor({ rate, compoundsPerYear }: YieldInput, years: number): number {
  if (compoundsPerYear === 0) return 1 + rate * years;
  return (1 + rate / compoundsPerYear) ** (compoundsPerYear * years);
}

/** Interest earned over one year, as a fraction of the starting balance. */
export function annualYield(input: YieldInput): number {
  return growthFactor(input, 1) - 1;
}

export function snapshotAt(input: YieldInput, years: number): Snapshot {
  // The epsilon keeps whole months whole, e.g. (7 / 12) * 12 = 7.000000000000001.
  const contributions = Math.floor(years * 12 + 1e-9);

  let balance = input.principal * growthFactor(input, years);
  for (let month = 1; month <= contributions; month++) {
    balance += input.monthlyContribution * growthFactor(input, Math.max(0, years - month / 12));
  }

  const deposited = input.principal + input.monthlyContribution * contributions;
  return { years, deposited, interest: balance - deposited, balance };
}

/** Snapshots from today to the end: yearly, or monthly for two years or less. */
export function buildSchedule(input: YieldInput): Snapshot[] {
  const stepsPerYear = input.years <= 2 ? 12 : 1;
  const steps = Math.ceil(input.years * stepsPerYear - 1e-9);
  const schedule = Array.from({ length: steps }, (_, step) => snapshotAt(input, step / stepsPerYear));
  return [...schedule, snapshotAt(input, input.years)];
}
