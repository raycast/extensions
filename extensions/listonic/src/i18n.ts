import { execFileSync } from "node:child_process";

// Raycast has no locale API. On macOS Node reports en-US, so read the preferred language from `defaults`;
// elsewhere (Windows) use Node's locale. Default: English.
function detect(): "pl" | "en" {
  let locale = Intl.DateTimeFormat().resolvedOptions().locale;
  if (process.platform === "darwin") {
    try {
      locale = execFileSync("defaults", ["read", "-g", "AppleLanguages"], { encoding: "utf8" }).split("\n")[1] ?? "";
    } catch {
      return "en";
    }
  }
  return /^\W*pl\b/i.test(locale) ? "pl" : "en";
}
export const lang = detect();

const en = {
  searchLists: "Search lists",
  openList: "Open List",
  undone: "Undone",
  redone: "Redone",
  undoFailed: "Could not undo",
  redoFailed: "Could not redo",
  undo: "Undo",
  redo: "Redo",
  saveFailed: "Could not save",
  deleteFailed: "Could not delete",
  addFailed: "Could not add",
  deleted: "Deleted",
  category: "Category",
  noBought: "No bought items",
  deleteBoughtQ: (n: number) => `Delete bought items (${n})?`,
  delete: "Delete",
  deletedBought: (n: number) => `Deleted bought items (${n})`,
  amount: "Amount",
  bought: "Bought",
  toBuy: "To Buy",
  added: "Added",
  add: (q: string) => `Add “${q}”`,
  addDetails: (q: string) => `Add “${q}” with Details`,
  addItem: "Add Item",
  markToBuy: "Mark as To Buy",
  markBought: "Mark as Bought",
  increase: "Increase Amount",
  decrease: "Decrease Amount",
  editItem: "Edit Item",
  changeCategory: "Change Category",
  deleteItem: "Delete Item",
  deleteBought: "Delete Bought Items",
  searchOrAdd: "Search or add an item",
  enterAdd: (q: string) => `Enter: add “${q}”`,
  typeToAdd: "Type a name to add an item",
  addDetailsHint: "⌘N: add with details",
  nameRequired: "Name is required",
  saved: "Saved",
  save: "Save",
  addShort: "Add",
  name: "Name",
  unit: "Unit",
  unitPlaceholder: "pcs, kg, l…",
  note: "Note",
};
const pl: typeof en = {
  searchLists: "Szukaj list",
  openList: "Otwórz Listę",
  undone: "Cofnięto",
  redone: "Ponowiono",
  undoFailed: "Nie udało się cofnąć",
  redoFailed: "Nie udało się ponowić",
  undo: "Cofnij",
  redo: "Ponów",
  saveFailed: "Nie udało się zapisać",
  deleteFailed: "Nie udało się usunąć",
  addFailed: "Nie udało się dodać",
  deleted: "Usunięto",
  category: "Kategoria",
  noBought: "Brak kupionych",
  deleteBoughtQ: (n) => `Usunąć kupione (${n})?`,
  delete: "Usuń",
  deletedBought: (n) => `Usunięto kupione (${n})`,
  amount: "Ilość",
  bought: "Kupione",
  toBuy: "Do Kupienia",
  added: "Dodano",
  add: (q) => `Dodaj „${q}”`,
  addDetails: (q) => `Dodaj „${q}” Ze Szczegółami`,
  addItem: "Dodaj Produkt",
  markToBuy: "Oznacz Jako Do Kupienia",
  markBought: "Oznacz Jako Kupione",
  increase: "Zwiększ Ilość",
  decrease: "Zmniejsz Ilość",
  editItem: "Edytuj Produkt",
  changeCategory: "Zmień Kategorię",
  deleteItem: "Usuń Produkt",
  deleteBought: "Usuń Kupione",
  searchOrAdd: "Szukaj lub dodaj produkt",
  enterAdd: (q) => `Enter: dodaj „${q}”`,
  typeToAdd: "Wpisz nazwę, aby dodać produkt",
  addDetailsHint: "⌘N: dodaj ze szczegółami",
  nameRequired: "Nazwa jest wymagana",
  saved: "Zapisano",
  save: "Zapisz",
  addShort: "Dodaj",
  name: "Nazwa",
  unit: "Jednostka",
  unitPlaceholder: "szt., kg, l…",
  note: "Notatka",
};
export const t = lang === "pl" ? pl : en;
