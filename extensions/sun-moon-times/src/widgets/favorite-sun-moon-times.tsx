import { Action, ActionPanel, launchCommand, LaunchType, Widget } from "@raycast/api"
import sunCalc from "suncalc"
import { getSunrise, getSunset } from "sunrise-sunset-js"
import { CityItem } from "../../types/CityItem"
import { useFavoritesState } from "../hooks/useFavorites"
import { countryList } from "../ressources/countryList"
import { convertDateToString } from "../utils/convertDateToString"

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
    const { favorites, isLoaded, loadError } = useFavoritesState()

    return (
        <Widget.List isLoading={!isLoaded} layout={Widget.List.Layout.Tiles}>
            <Widget.EmptyState
                title={loadError ? "Couldn't load favorite cities" : "No favorite cities yet"}
                subtitle={loadError ?? "Add cities your favorites to see their daily times here."}
            />
            {favorites.slice(0, 12).map((city) => {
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
                        subtitle={`${countryList[city.countryCode]?.flag ?? "🌍"} ${city.name} · ${timezoneOffset}`}
                        actions={
                            <ActionPanel>
                                <Action
                                    title="Open City in Sun/Moon Times"
                                    onAction={() =>
                                        launchCommand({
                                            name: "index",
                                            type: LaunchType.UserInitiated,
                                            context: { cityName: city.name },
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
