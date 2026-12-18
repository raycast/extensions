import { Action, ActionPanel, Form } from "@raycast/api";
import { useForm } from "@raycast/utils";

import { cities, cityKeywords, cityTitle } from "../lib/cities";
import type { Clock } from "../lib/clocks";

function initialCityIndex() {
  const localTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return Math.max(
    cities.findIndex((city) => city.timeZone === localTimeZone),
    0,
  );
}

export function AddClockForm(props: { onSubmit: (clock: Omit<Clock, "id">) => void }) {
  const initialIndex = initialCityIndex();
  const { handleSubmit, itemProps, values, setValue } = useForm<{ city: string; label: string }>({
    initialValues: { city: String(initialIndex), label: cities[initialIndex].name },
    validation: { label: (value) => (value?.trim() ? undefined : "Enter a label") },
    onSubmit: ({ city, label }) => props.onSubmit({ label: label.trim(), timeZone: cities[Number(city)].timeZone }),
  });

  function changeCity(value: string) {
    const labelFollowsCity = !values.label.trim() || values.label === cities[Number(values.city)].name;
    setValue("city", value);
    if (labelFollowsCity) {
      setValue("label", cities[Number(value)].name);
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Clock" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        title="City"
        placeholder="Search cities, countries or time zones"
        {...itemProps.city}
        onChange={changeCity}
      >
        {cities.map((city, index) => (
          <Form.Dropdown.Item
            key={`${city.name}-${city.country}-${city.timeZone}`}
            value={String(index)}
            title={cityTitle(city)}
            keywords={cityKeywords(city)}
          />
        ))}
      </Form.Dropdown>
      <Form.TextField title="Label" placeholder="A city or a person, e.g. Tokyo or Aiko" {...itemProps.label} />
    </Form>
  );
}
