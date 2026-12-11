import { showFailureToast } from "@raycast/utils";
import {
  Action,
  ActionPanel,
  Detail,
  Form,
  getPreferenceValues,
  useNavigation,
} from "@raycast/api";
import { euro, number, savings } from "./core";
type Values = {
  liters: string;
  reference: string;
  target: string;
  extraKm: string;
  consumption: string;
};
export function Calculator({ target }: { target?: number }) {
  const { push } = useNavigation();
  const prefs = getPreferenceValues<Preferences>();
  function calculate(v: Values) {
    try {
      const result = savings(
        number(v.liters),
        number(v.reference),
        number(v.target),
        number(v.extraKm),
        number(v.consumption),
      );
      push(
        <Detail
          markdown={`# ${euro(result.net)} net savings\n\n| Item | Amount |\n| --- | ---: |\n| Refueling Cost | ${euro(result.cost)} |\n| Gross Savings | ${euro(result.gross)} |\n| Detour Cost | ${euro(result.travel)} |\n| **Net Savings** | **${euro(result.net)}** |\n\nEstimate based on your inputs. Extra kilometers mean the total additional driving distance, not straight-line distance.`}
        />,
      );
    } catch (e) {
      void showFailureToast(e, { title: "Check Your Inputs" });
    }
  }
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Calculate Savings" onSubmit={calculate} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="liters"
        placeholder="40"
        title="Liters"
        defaultValue={prefs.liters || "40"}
      />
      <Form.TextField
        id="reference"
        title="Usual Price (€/L)"
        placeholder="1,500"
      />
      <Form.TextField
        id="target"
        placeholder="1,300"
        title="Alternative Price (€/L)"
        defaultValue={target?.toFixed(3).replace(".", ",") || ""}
      />
      <Form.Separator />
      <Form.TextField
        id="extraKm"
        placeholder="0"
        title="Total Extra Distance (km)"
        defaultValue="0"
      />
      <Form.TextField
        id="consumption"
        placeholder="7"
        title="Fuel Consumption (L/100 km)"
        defaultValue="7"
      />
      <Form.Description text="Enter 0 km if no detour is needed. Adjust fuel consumption to match your vehicle." />
    </Form>
  );
}
export default function Command() {
  return <Calculator />;
}
