import {
  getHumidityFromState,
  getPressureFromState,
  getTemperatureFromState,
  getWindspeedFromState,
  weatherConditionToIcon,
  weatherConditionToText,
} from "@components/weather/utils";
import { OpenCommandAction, useWidgetStates, WidgetEmptyState } from "@components/widget/utils";
import { getStateTooltip } from "@lib/utils";
import { ActionPanel, getPreferenceValues, Widget } from "@raycast/api";

export default function WeatherWidget() {
  const configured = getPreferenceValues<Preferences.Widgets.Weather>().entity?.trim();
  const { states, error, isLoading } = useWidgetStates();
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
