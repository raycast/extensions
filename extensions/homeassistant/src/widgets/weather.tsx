import { EntityPickerSubmenu, useWidgetSelection } from "@components/widget/selection";
import {
  getHumidityFromState,
  getPressureFromState,
  getTemperatureFromState,
  getWindspeedFromState,
  weatherConditionToIcon,
  weatherConditionToText,
} from "@components/weather/utils";
import { OpenCommandAction, useWidgetDomainStates, WidgetEmptyState } from "@components/widget/utils";
import { getStateTooltip } from "@lib/utils";
import { ActionPanel, getPreferenceValues, Widget } from "@raycast/api";

export default function WeatherWidget() {
  const [selected, setSelected] = useWidgetSelection("weather");
  const configured = selected[0] ?? getPreferenceValues<Preferences.Widgets.Weather>().entity?.trim();
  const { states, error, isLoading } = useWidgetDomainStates("weather");
  const weather = states?.find((s) => (configured ? s.entity_id === configured : s.entity_id.startsWith("weather.")));
  const temperature = getTemperatureFromState(weather);
  const tooltip = weather && getStateTooltip(weather);
  const values = weather && [
    {
      title: weatherConditionToText(weather.state),
      value: temperature ? `${weatherConditionToIcon(weather.state)} ${temperature}` : undefined,
    },
    { title: "Humidity", value: getHumidityFromState(weather) },
    { title: "Wind", value: getWindspeedFromState(weather) },
    { title: "Pressure", value: getPressureFromState(weather) },
  ];
  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <OpenCommandAction name="weather" title="Show Forecast" />
          <EntityPickerSubmenu
            title="Choose Weather Entity"
            candidates={states?.filter((s) => s.entity_id.startsWith("weather."))}
            selected={selected}
            current={weather?.entity_id}
            onChange={setSelected}
          />
        </ActionPanel>
      }
    >
      <WidgetEmptyState error={error} title="No weather entity found" subtitle={configured} />
      {values?.map(
        ({ title, value }, index) =>
          value && <Widget.Stats.Item key={index} title={title} value={value} tooltip={tooltip} />,
      )}
    </Widget.Stats>
  );
}
