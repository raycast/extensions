import { List } from "@raycast/api";

const CODES =
  "us gb ca au de fr es it nl be ch at pl ua se no dk fi pt cz ro gr hu tr il ae sa eg za ng in id my ph sg th vn jp kr tw hk cn nz ie br mx ar cl co pe".split(
    " ",
  );
const names = new Intl.DisplayNames(["en"], { type: "region" });

export const countryName = (code: string) => names.of(code.toUpperCase()) ?? code.toUpperCase();

export function CountryDropdown({ onChange }: { onChange: (code: string) => void }) {
  return (
    <List.Dropdown tooltip="App Store Country" storeValue onChange={onChange}>
      {CODES.map((c) => (
        <List.Dropdown.Item key={c} value={c} title={countryName(c)} />
      ))}
    </List.Dropdown>
  );
}
