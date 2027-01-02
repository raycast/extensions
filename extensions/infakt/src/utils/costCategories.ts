/**
 * inFakt has no endpoint with the categories, only this list in its documentation. 29 to 31 are withdrawn.
 * `name` is what inFakt calls the category in a cost.
 */
export const costCategories = [
  { value: "17", title: "Accounting Services", name: "Usługi księgowe" },
  { value: "13", title: "Advertising", name: "Reklama" },
  { value: "28", title: "Business Owner Expenses", name: "Wydatki przedsiębiorcy" },
  { value: "2", title: "Business Trip", name: "Delegacja" },
  { value: "32", title: "Cash Register", name: "Kasa fiskalna" },
  { value: "16", title: "Catering Services", name: "Usługi gastronomiczne" },
  { value: "22", title: "Computer Expenses", name: "Wydatki związane z komputerem" },
  { value: "15", title: "Electronic Services", name: "Usługi elektroniczne" },
  { value: "26", title: "Employee Social Security (ZUS)", name: "ZUS za pracownika" },
  { value: "9", title: "Fuel", name: "Paliwo" },
  { value: "25", title: "Goods and Materials", name: "Zakup towarów i/lub materiałów" },
  { value: "3", title: "Hotel", name: "Hotel" },
  { value: "8", title: "Housing Fees", name: "Opłaty mieszkaniowe" },
  { value: "10", title: "Income Tax (PIT) Payment", name: "Płatność za PIT" },
  { value: "33", title: "Input VAT Correction", name: "Korekta podatku naliczonego" },
  { value: "20", title: "Insurance Services", name: "Usługi ubezpieczeniowe" },
  { value: "5", title: "Internet", name: "Internet" },
  { value: "12", title: "Lease Payment", name: "Rata leasingowa" },
  { value: "18", title: "Legal Services", name: "Usługi prawne" },
  { value: "24", title: "Office Equipment", name: "Wyposażenie biura" },
  { value: "1", title: "Office Supplies", name: "Artykuły biurowe" },
  { value: "4", title: "Other", name: "Inne" },
  { value: "7", title: "Professional Literature", name: "Literatura specjalistyczna" },
  { value: "27", title: "Research and Development", name: "Badania i rozwój" },
  { value: "23", title: "Salary", name: "Wynagrodzenie" },
  { value: "19", title: "Telecommunications Services", name: "Usługi telekomunikacyjne" },
  { value: "14", title: "Training", name: "Szkolenia" },
  { value: "21", title: "Transport Expenses", name: "Wydatki na transport" },
  { value: "11", title: "VAT Payment", name: "Płatność za VAT" },
  { value: "6", title: "Vehicle Costs", name: "Koszty pojazdu" },
];

/** The English name of a category that came with a cost. */
export function categoryLabel(name: string | null) {
  return costCategories.find((category) => category.name === name)?.title ?? name;
}
