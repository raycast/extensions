import { Action, ActionPanel, getPreferenceValues, launchCommand, LaunchType, Widget } from "@raycast/api"
import sunCalc from "suncalc"
import { getSunrise, getSunset } from "sunrise-sunset-js"
import { CityItem } from "../../types/CityItem"
import { useCurrentLocationFavorite } from "../hooks/useCurrentLocationFavorite"
import { useFavoritesState } from "../hooks/useFavorites"
import { countryList } from "../ressources/countryList"
import { Preferences } from "../types/Preferences"
import { convertDateToString } from "../utils/convertDateToString"
import { CURRENT_LOCATION_ID } from "../utils/currentLocation"

function formatEvent(date: Date | undefined, timezone: string): string {
    return date ? convertDateToString(date, timezone) : "—"
}

function getTimezoneOffset(date: Date, timezone: string): string {
    const resolvedTimezone = timezone === "America/Ciudad_Juarez" ? "America/Boise" : timezone
    return (
        new Intl.DateTimeFormat("en-US", { timeZone: resolvedTimezone, timeZoneName: "shortOffset" })
            .formatToParts(date)
            .find((part) => part.type === "timeZoneName")?.value ?? timezone
    )
}

function getTodayTimes(city: CityItem) {
    const { lat, lon } = city.coordinates
    const now = new Date()
    const adjustedDate = new Date(now.getTime() - now.getTimezoneOffset() * 60 * 1000)
    const moon = sunCalc.getMoonTimes(now, lat, lon)

    return {
        sunrise: getSunrise(lat, lon, adjustedDate),
        sunset: getSunset(lat, lon, adjustedDate),
        moonrise: moon.rise,
        moonset: moon.set,
    }
}

export default function FavoriteSunTimesWidget() {
    const { favorites, setFavorites, isLoaded, loadError } = useFavoritesState()
    const { isLoading: isLocationLoading } = useCurrentLocationFavorite({ setFavorites, isLoaded })
    const { useCurrentLocation = false } = getPreferenceValues<Preferences>()
    const visibleFavorites = useCurrentLocation
        ? favorites
        : favorites.filter((city) => city.geonameId !== CURRENT_LOCATION_ID)

    return (
        <Widget.List isLoading={!isLoaded || isLocationLoading} layout={Widget.List.Layout.Tiles}>
            <Widget.EmptyState
                title={loadError ? "Couldn't load favorite cities" : "No favorite cities yet"}
                subtitle={loadError ?? "Add cities your favorites to see their daily times here."}
            />
            {visibleFavorites.slice(0, 12).map((city) => {
                const times = getTodayTimes(city)
                const timezone = city.timezone
                const timezoneOffset = getTimezoneOffset(new Date(), timezone)
                const title = `☀️ ↑ ${formatEvent(times.sunrise, timezone)} ↓ ${formatEvent(
                    times.sunset,
                    timezone
                )}\n🌙 ↑ ${formatEvent(times.moonrise, timezone)} ↓ ${formatEvent(times.moonset, timezone)}`

                return (
                    <Widget.List.Item
                        key={city.geonameId}
                        id={String(city.geonameId)}
                        title={title}
                        subtitle={`${
                            city.geonameId === CURRENT_LOCATION_ID ? "📍" : countryList[city.countryCode]?.flag ?? "🌍"
                        } ${city.name} · ${timezoneOffset}`}
                        actions={
                            <ActionPanel>
                                <Action
                                    title="Open City in Sun/Moon Times"
                                    onAction={() =>
                                        launchCommand({
                                            name: "index",
                                            type: LaunchType.UserInitiated,
                                            context:
                                                city.geonameId === CURRENT_LOCATION_ID ? {} : { cityName: city.name },
                                        })
                                    }
                                />
                            </ActionPanel>
                        }
                    />
                )
            })}
        </Widget.List>
    )
}
