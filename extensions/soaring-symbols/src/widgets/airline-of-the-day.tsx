import { Action, ActionPanel, Color, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { previewSource } from "../utils/airlines";
import { fetchAirlinesQuietly } from "../utils/fetch";
import { airlineCodes, airlineOfTheDay, brandColor, CopyIconSVGAction, OpenAirlineInfoAction } from "../utils/widget";

// One ring with the airline's icon inside, filled in its brand color
export default function AirlineOfTheDay() {
  // The quiet fetch falls back to the bundled list, so the card never needs a toast
  const { data: airlines = [], isLoading } = useCachedPromise(fetchAirlinesQuietly, [], {
    onError: () => undefined,
  });

  // A card can stay visible across midnight, when the next airline is due, and the manifest interval only runs while
  // it's hidden: re-render at the next local midnight. Each run of the effect waits for the one after.
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const timeout = setTimeout(() => setToday(new Date()), midnight.getTime() - Date.now());
    return () => clearTimeout(timeout);
  }, [today]);

  const airline = airlineOfTheDay(airlines, today);
  const icon = airline ? previewSource(airline, "icon") : undefined;

  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        airline && (
          <ActionPanel>
            <OpenAirlineInfoAction airline={airline} />
            <CopyIconSVGAction airline={airline} />
            {airline.icao && <Action.CopyToClipboard title="Copy ICAO Code" content={airline.icao} />}
          </ActionPanel>
        )
      }
    >
      {airline && (
        <Widget.Gauges.Item
          // A ring with an icon shows its title only on hover: beside it, the reading sits on top and the subtitle under it
          title={airline.name}
          value={airline.name}
          subtitle={airlineCodes(airline)}
          fraction={1}
          color={brandColor(airline) ?? Color.SecondaryText}
          icon={icon && { source: icon }}
        />
      )}
      <Widget.EmptyState title="Airline of the Day" />
    </Widget.Gauges>
  );
}
