import { Country, getCompany, summarize } from "../api";

type Input = {
  /** Country where the company is registered: "lt", "lv" or "ee". */
  country: Country;
  /** Registration code from the national register, e.g. "10234957". Call search-companies first when you only have a name. */
  registrationCode: string;
};

/** Get one company's register record: status, legal form, founding date, address, VAT codes, LEI, industry, employees, revenue, profit, share capital and websites. */
export default async function tool(input: Input) {
  return summarize(await getCompany(input.country, input.registrationCode));
}
